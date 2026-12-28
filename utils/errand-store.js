// 校园跑腿 - 统一任务数据层
// 状态口径与实验指导书一致：PENDING 待接单 / ONGOING 进行中 / COMPLETED 已完成 / CANCELLED 已取消。
// 默认使用本地缓存模拟数据；调用 utils/request.setBaseUrl() 后自动切换为后端 REST 联调模式。
// 所有方法统一返回 Promise<{ data, error }>，不 reject，页面按 loading / success / fail 三类状态处理。

const request = require('./request');
const { estimate } = require('./geo');

const TASKS_KEY = 'campus_errand_tasks_local';
const SEED_KEY = 'campus_errand_seeded_local';
const USER_KEY = 'campus_errand_user';
const DEFAULT_NAME = '校园同学';
// 种子任务里"我接的单"用这个标记代替写死的昵称，normalize 时替换成当前用户。
const ME_MARKER = '__ME__';

const STATUS_LABEL = {
    PENDING: '待接单',
    ONGOING: '进行中',
    COMPLETED: '已完成',
    CANCELLED: '已取消',
};
const LEGACY_STATUS = { open: 'PENDING', doing: 'ONGOING', done: 'COMPLETED', cancelled: 'CANCELLED' };
const TYPE_ICON = { 快递: '📦', 外卖: '🍚', 代买: '🛍️', 其他: '📝' };
const ACTION_LABEL = {
    create: '发布任务',
    take: '接单成功',
    finish: '标记完成',
    giveup: '放弃接单，退回大厅',
    cancel: '发布人取消订单',
    rate: '提交评价',
};

const ERR = {
    NOT_FOUND_OR_FORBIDDEN: { code: 'NOT_FOUND_OR_FORBIDDEN', message: '操作失败，任务可能已被删除或无权修改' },
    INVALID_ID: { code: 'INVALID_ID', message: '缺少任务 id' },
    INVALID_PAYLOAD: { code: 'INVALID_PAYLOAD', message: '请填写任务标题' },
    INVALID_REWARD: { code: 'INVALID_REWARD', message: '酬劳需为大于 0 的数值' },
    INVALID_CONTACT: { code: 'INVALID_CONTACT', message: '请填写联系方式' },
    INVALID_LOCATION: { code: 'INVALID_LOCATION', message: '请至少填写一个地点' },
    INVALID_STATUS: { code: 'INVALID_STATUS', message: '当前任务状态不允许该操作' },
};

let idCounter = 0;

const store = {
    // 全量任务列表（供"我的"、全局状态与统计使用）。
    list() {
        if (request.isRemoteMode()) {
            return remote('GET', '/errands').then(result => mapResult(result, data => arrayOf(data).map(normalizeTask)));
        }
        return safely(() => mockGuard() || {
            data: readTasks().map(task => normalize(task, currentName())),
            error: null,
        });
    },

    // 分页查询：支持状态筛选、角色筛选、页码与每页条数，供首页/订单列表的下拉刷新与触底加载。
    query(options) {
        const opts = options || {};
        const page = Math.max(1, Number(opts.page) || 1);
        const pageSize = Math.max(1, Number(opts.pageSize) || 4);
        const status = opts.status || 'ALL';
        const role = opts.role || 'all';
        const me = currentName();

        const collect = tasks => {
            let rows = tasks.map(task => normalize(task, me));
            if (status !== 'ALL') {
                rows = rows.filter(row => row.status === status);
            }
            if (role === 'published') {
                rows = rows.filter(row => row.publisher === '我');
            } else if (role === 'taken') {
                rows = rows.filter(row => row.taker === '我');
            }
            const start = (page - 1) * pageSize;
            const items = rows.slice(start, start + pageSize);
            return {
                items,
                total: rows.length,
                page,
                pageSize,
                hasMore: start + items.length < rows.length,
            };
        };

        if (request.isRemoteMode()) {
            return remote('GET', '/errands', { status, role, page, pageSize })
                .then(result => mapResult(result, data => collect(arrayOf(Array.isArray(data) ? data : data.items))));
        }
        return safely(() => mockGuard() || { data: collect(readTasks()), error: null });
    },

    detail(id) {
        if (isInvalidId(id)) {
            return Promise.resolve({ data: null, error: ERR.INVALID_ID });
        }
        if (request.isRemoteMode()) {
            return remote('GET', '/errands/' + encodeURIComponent(String(id)))
                .then(result => mapResult(result, data => normalize(data)));
        }
        return safely(() => {
            const guard = mockGuard();
            if (guard) return guard;
            const target = findById(readTasks(), String(id));
            if (!target) return { data: null, error: ERR.NOT_FOUND_OR_FORBIDDEN };
            return { data: normalize(target, currentName()), error: null };
        });
    },

    create(payload) {
        const row = toCreateRow(payload);
        const check = validateCreateRow(row);
        if (check) {
            return Promise.resolve({ data: null, error: check });
        }
        const body = {
            title: row.title,
            type: row.type,
            from: row.from,
            to: row.to,
            reward: row.reward,
            contact: row.contact,
            note: row.note,
            images: row.images,
        };
        if (request.isRemoteMode()) {
            return remote('POST', '/errands', body).then(result => mapResult(result, data => normalize(data)));
        }
        return safely(() => {
            const guard = mockGuard();
            if (guard) return guard;
            const now = Date.now();
            const me = currentName();
            const task = {
                id: createTaskId(now),
                title: body.title,
                type: body.type,
                icon: TYPE_ICON[body.type] || '📝',
                from: body.from,
                to: body.to,
                reward: body.reward,
                contact: body.contact,
                note: body.note,
                images: body.images,
                rating: 0,
                comment: '',
                status: 'PENDING',
                publisher: me,
                taker: '',
                createdAt: now,
                updatedAt: now,
                logs: [{ action: 'create', status: 'PENDING', at: now }],
            };
            const tasks = readTasks();
            tasks.unshift(task);
            writeTasks(tasks);
            return { data: normalize(task, me), error: null };
        });
    },

    // 接单：仅待接单、且不是自己发布的任务可接。
    take(id) {
        return changeStatus(id, 'take');
    },

    // 完成：仅接单人可标记完成。
    finish(id) {
        return changeStatus(id, 'finish');
    },

    // 放弃接单：仅接单人可把进行中的任务退回待接单。
    giveUp(id) {
        return changeStatus(id, 'giveup');
    },

    // 取消订单：仅发布人可在待接单状态取消。
    cancel(id) {
        return changeStatus(id, 'cancel');
    },

    // 评价：已完成的任务，由发布人或接单人提交 1~5 分与评语。
    rate(id, rating, comment) {
        if (isInvalidId(id)) {
            return Promise.resolve({ data: null, error: ERR.INVALID_ID });
        }
        const score = Number(rating);
        if (!Number.isFinite(score) || score < 1 || score > 5) {
            return Promise.resolve({ data: null, error: { code: 'INVALID_RATING', message: '请选择 1~5 分' } });
        }
        const body = { rating: score, comment: String(comment || '').trim() };
        if (request.isRemoteMode()) {
            return remote('POST', '/errands/' + encodeURIComponent(String(id)) + '/rate', body)
                .then(result => mapResult(result, data => normalize(data)));
        }
        return safely(() => {
            const guard = mockGuard();
            if (guard) return guard;
            const me = currentName();
            const tasks = readTasks();
            const index = findIndexById(tasks, String(id));
            if (index === -1) return { data: null, error: ERR.NOT_FOUND_OR_FORBIDDEN };
            const current = tasks[index];
            const isRelated = current.publisher === me || current.taker === me || current.taker === ME_MARKER;
            if (current.status !== 'COMPLETED' || !isRelated) {
                return { data: null, error: ERR.INVALID_STATUS };
            }
            current.rating = score;
            current.comment = body.comment;
            current.updatedAt = Date.now();
            appendLog(current, 'rate', current.updatedAt);
            tasks[index] = current;
            writeTasks(tasks);
            return { data: normalize(current, me), error: null };
        });
    },

    // 删除：仅发布人可删除自己的任务。
    remove(id) {
        if (isInvalidId(id)) {
            return Promise.resolve({ data: null, error: ERR.INVALID_ID });
        }
        if (request.isRemoteMode()) {
            return remote('DELETE', '/errands/' + encodeURIComponent(String(id)))
                .then(result => mapResult(result, () => ({ removed: 1 })));
        }
        return safely(() => {
            const guard = mockGuard();
            if (guard) return guard;
            const me = currentName();
            const tasks = readTasks();
            const target = findById(tasks, String(id));
            if (!target || target.publisher !== me) {
                return { data: null, error: ERR.NOT_FOUND_OR_FORBIDDEN };
            }
            writeTasks(tasks.filter(item => item.id !== String(id)));
            return { data: { removed: 1 }, error: null };
        });
    },
};

function currentName() {
    try {
        const user = wx.getStorageSync(USER_KEY);
        if (user && typeof user.name === 'string' && user.name.trim() !== '') {
            return user.name.trim();
        }
    } catch (error) {
        // 忽略，使用默认名
    }
    return DEFAULT_NAME;
}

function mockGuard() {
    const code = request.getMockFailure();
    if (!code) return null;
    return { data: null, error: request.ERRORS[code] || request.ERRORS.NETWORK_ERROR };
}

function remote(method, path, data) {
    return request.request({ method, url: path, data: data || {} });
}

function mapResult(result, mapper) {
    if (result.error) {
        return { data: null, error: result.error };
    }
    try {
        return { data: mapper(result.data), error: null };
    } catch (error) {
        return { data: null, error: { code: 'INVALID_RESPONSE', message: '响应数据格式异常' } };
    }
}

function arrayOf(value) {
    return Array.isArray(value) ? value : [];
}

function changeStatus(id, action) {
    if (isInvalidId(id)) {
        return Promise.resolve({ data: null, error: ERR.INVALID_ID });
    }
    const path = '/errands/' + encodeURIComponent(String(id)) + '/' + action;
    if (request.isRemoteMode()) {
        return remote('POST', path).then(result => mapResult(result, data => normalize(data)));
    }
    return safely(() => {
        const guard = mockGuard();
        if (guard) return guard;
        const me = currentName();
        const tasks = readTasks();
        const index = findIndexById(tasks, String(id));
        if (index === -1) {
            return { data: null, error: ERR.NOT_FOUND_OR_FORBIDDEN };
        }
        const current = tasks[index];
        const isMine = current.publisher === me;
        const isMyTake = current.taker === me || current.taker === ME_MARKER;
        const status = normalizeStatus(current.status);

        if (action === 'take') {
            if (status !== 'PENDING' || isMine) return { data: null, error: ERR.INVALID_STATUS };
            current.status = 'ONGOING';
            current.taker = me;
        } else if (action === 'finish') {
            if (status !== 'ONGOING' || !isMyTake) return { data: null, error: ERR.INVALID_STATUS };
            current.status = 'COMPLETED';
        } else if (action === 'giveup') {
            if (status !== 'ONGOING' || !isMyTake) return { data: null, error: ERR.INVALID_STATUS };
            current.status = 'PENDING';
            current.taker = '';
        } else if (action === 'cancel') {
            if (status !== 'PENDING' || !isMine) return { data: null, error: ERR.INVALID_STATUS };
            current.status = 'CANCELLED';
        } else {
            return { data: null, error: ERR.INVALID_STATUS };
        }
        current.updatedAt = Date.now();
        appendLog(current, action, current.updatedAt);
        tasks[index] = current;
        writeTasks(tasks);
        return { data: normalize(current, me), error: null };
    });
}

function appendLog(task, action, at) {
    if (!Array.isArray(task.logs)) {
        task.logs = [];
    }
    task.logs.push({ action, status: normalizeStatus(task.status), at });
}

function validateCreateRow(row) {
    if (!row.title) return ERR.INVALID_PAYLOAD;
    if (!row.from && !row.to) return ERR.INVALID_LOCATION;
    if (!row.contact) return ERR.INVALID_CONTACT;
    const reward = Number(row.reward);
    if (!Number.isFinite(reward) || reward <= 0) return ERR.INVALID_REWARD;
    return null;
}

function toCreateRow(payload) {
    const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    return {
        title: typeof source.title === 'string' ? source.title.trim() : '',
        type: typeof source.type === 'string' && source.type ? source.type : '其他',
        from: typeof source.from === 'string' ? source.from.trim() : '',
        to: typeof source.to === 'string' ? source.to.trim() : '',
        reward: source.reward === undefined || source.reward === null ? '' : String(source.reward).trim(),
        contact: typeof source.contact === 'string' ? source.contact.trim() : '',
        note: typeof source.note === 'string' ? source.note.trim() : '',
        images: Array.isArray(source.images) ? source.images.filter(isImageRef) : [],
    };
}

function isImageRef(item) {
    return item && typeof item.fileId === 'string' && item.fileId !== '' && typeof item.url === 'string';
}

function normalizeStatus(value) {
    if (LEGACY_STATUS[value]) return LEGACY_STATUS[value];
    return STATUS_LABEL[value] ? value : 'PENDING';
}

function readTasks() {
    const seeded = wx.getStorageSync(SEED_KEY);
    if (!seeded) {
        const seeds = buildSeeds();
        writeTasks(seeds);
        try {
            wx.setStorageSync(SEED_KEY, true);
        } catch (error) {
            // 忽略
        }
        return seeds;
    }
    const value = wx.getStorageSync(TASKS_KEY);
    if (!Array.isArray(value)) {
        return [];
    }
    return migrateLegacy(value.filter(isStoredTask).sort((left, right) => right.updatedAt - left.updatedAt));
}

// 兼容旧缓存：状态值升级为 PENDING/ONGOING/COMPLETED/CANCELLED，
// 并把种子任务里写死的接单人换成 __ME__ 标记。
function migrateLegacy(tasks) {
    let changed = false;
    tasks.forEach(task => {
        const canonical = normalizeStatus(task.status);
        if (canonical !== task.status) {
            task.status = canonical;
            changed = true;
        }
        if (typeof task.id === 'string' && task.id.indexOf('seed-') === 0 && task.taker === DEFAULT_NAME) {
            task.taker = ME_MARKER;
            changed = true;
        }
        if (!Array.isArray(task.logs)) {
            task.logs = [{ action: 'create', status: 'PENDING', at: task.createdAt }];
            if (task.status === 'ONGOING') {
                task.logs.push({ action: 'take', status: 'ONGOING', at: task.updatedAt });
            }
            changed = true;
        }
    });
    if (changed) {
        writeTasks(tasks);
    }
    return tasks;
}

function writeTasks(tasks) {
    try {
        wx.setStorageSync(TASKS_KEY, tasks);
    } catch (error) {
        // 忽略
    }
}

function normalize(item, me) {
    const data = item || {};
    const status = normalizeStatus(data.status);
    const route = estimate(data.from || '', data.to || '');
    const takerName = data.taker === ME_MARKER ? me : (data.taker || '');
    const logs = Array.isArray(data.logs) && data.logs.length
        ? data.logs
        : [{ action: 'create', status: 'PENDING', at: data.createdAt || Date.now() }];
    const timeline = logs.map(log => ({
        action: log.action,
        label: ACTION_LABEL[log.action] || STATUS_LABEL[normalizeStatus(log.status)] || '状态更新',
        status: normalizeStatus(log.status),
        timeText: formatClock(log.at),
    }));
    return {
        id: String(data.id || ''),
        title: data.title || '',
        type: data.type || '其他',
        icon: data.icon || TYPE_ICON[data.type] || '📝',
        from: data.from || '',
        to: data.to || '',
        reward: String(data.reward || ''),
        contact: data.contact || '',
        note: data.note || '',
        images: Array.isArray(data.images) ? data.images.filter(isImageRef) : [],
        rating: Number(data.rating) || 0,
        comment: data.comment || '',
        status,
        statusLabel: STATUS_LABEL[status],
        publisher: data.publisher === me ? '我' : (data.publisher || ''),
        taker: takerName === me ? '我' : takerName,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        timeline,
        distanceM: route.distanceM,
        distanceText: route.distanceText,
        minutes: route.minutes,
        etaText: route.etaText,
    };
}

function formatClock(timestamp) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    const date = new Date(value);
    const pad = n => (n < 10 ? '0' + n : String(n));
    return (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function buildSeeds() {
    const now = Date.now();
    const seeds = [
        {
            title: '菜鸟驿站取快递', type: '快递', from: '菜鸟驿站', to: '3 号宿舍楼',
            reward: '2', contact: '13800001111', note: '快递有点重，麻烦帮忙送上楼～', publisher: '小明', status: 'PENDING', taker: '',
        },
        {
            title: '食堂带一份午饭', type: '外卖', from: '第一食堂', to: '图书馆',
            reward: '3', contact: '13800002222', note: '不要辣，谢谢！', publisher: '小红', status: 'PENDING', taker: '',
        },
        {
            title: '取高铁站的演出票', type: '快递', from: '武汉火车站', to: '3 号宿舍楼',
            reward: '30', contact: '13800003333', note: '跨城急件，辛苦跑一趟，重酬答谢！', publisher: '阿强', status: 'PENDING', taker: '',
        },
        {
            title: '帮忙打印复习资料', type: '其他', from: '校园文印店', to: '教学楼 A 座',
            reward: '5', contact: '13800004444', note: '双面打印 20 页', publisher: '小美', status: 'PENDING', taker: '',
        },
        {
            title: '代买一瓶矿泉水', type: '代买', from: '校园便利店', to: '操场',
            reward: '1', contact: '13800005555', note: '', publisher: '小丽', status: 'ONGOING', taker: ME_MARKER,
        },
        {
            title: '代取图书馆预约书', type: '其他', from: '图书馆', to: '2 号宿舍楼',
            reward: '2', contact: '13800006666', note: '已放在一楼服务台', publisher: '阿明', status: 'COMPLETED', taker: '小杰',
        },
    ];
    return seeds.map((seed, index) => {
        const at = now - (index + 1) * 600000;
        const logs = [{ action: 'create', status: 'PENDING', at }];
        if (seed.status === 'ONGOING') {
            logs.push({ action: 'take', status: 'ONGOING', at: at + 60000 });
        } else if (seed.status === 'COMPLETED') {
            logs.push({ action: 'take', status: 'ONGOING', at: at + 60000 });
            logs.push({ action: 'finish', status: 'COMPLETED', at: at + 120000 });
        }
        return {
            id: 'seed-' + String(index + 1),
            title: seed.title,
            type: seed.type,
            icon: TYPE_ICON[seed.type] || '📝',
            from: seed.from,
            to: seed.to,
            reward: seed.reward,
            contact: seed.contact,
            note: seed.note,
            images: [],
            rating: 0,
            comment: '',
            status: seed.status,
            publisher: seed.publisher,
            taker: seed.taker,
            createdAt: at,
            updatedAt: at,
            logs,
        };
    });
}

function safely(executor) {
    return Promise.resolve()
        .then(executor)
        .catch(error => ({ data: null, error: { code: 'CLIENT_EXCEPTION', message: (error && error.message) || '' } }));
}

function isStoredTask(item) {
    return item !== null
        && typeof item === 'object'
        && (typeof item.id === 'string' || typeof item.id === 'number')
        && typeof item.title === 'string'
        && typeof item.status === 'string'
        && typeof item.createdAt === 'number'
        && typeof item.updatedAt === 'number';
}

function findById(tasks, id) {
    const index = findIndexById(tasks, id);
    return index === -1 ? null : tasks[index];
}

function findIndexById(tasks, id) {
    for (let i = 0; i < tasks.length; i += 1) {
        if (tasks[i].id === id) {
            return i;
        }
    }
    return -1;
}

function createTaskId(timestamp) {
    idCounter = (idCounter + 1) % 1000000;
    return String(timestamp) + '-' + String(idCounter);
}

function isInvalidId(id) {
    if (typeof id === 'string') return id.trim() === '';
    if (typeof id === 'number') return !Number.isFinite(id);
    return true;
}

module.exports = { store, STATUS_LABEL, TYPE_ICON, normalizeStatus };
