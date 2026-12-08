// 校园跑腿 - 本地任务数据层（课堂作业演示用）
// 数据存在本机缓存，不依赖后端。所有方法返回 Promise<{ data, error }>，不 reject。
// 当前登录用户的名字来自 components/login-panel 写入的 campus_errand_user。
// 页面里"我"的判定沿用字符串 '我'：规范化时把属于当前用户的 publisher/taker 显示为 '我'。

const { estimate } = require('./geo');

const TASKS_KEY = 'campus_errand_tasks_local';
const SEED_KEY = 'campus_errand_seeded_local';
const USER_KEY = 'campus_errand_user';
const DEFAULT_NAME = '校园同学';
// 种子任务里"我接的单"用这个标记代替写死的名字，normalize 时替换成当前用户，
// 这样无论演示者把昵称改成什么，那条示例任务始终归属"我"。
const ME_MARKER = '__ME__';

const NOT_FOUND_OR_FORBIDDEN = {
    code: 'NOT_FOUND_OR_FORBIDDEN',
    message: '操作失败，任务可能已被删除或无权修改',
};
const INVALID_ID = { code: 'INVALID_ID', message: '缺少任务 id' };
const INVALID_PAYLOAD = { code: 'INVALID_PAYLOAD', message: '请填写任务标题' };
const STATUS_ERROR = { code: 'INVALID_STATUS', message: '当前任务状态不允许该操作' };

const STATUS_LABEL = { open: '待接单', doing: '进行中', done: '已完成' };
const TYPE_ICON = { 快递: '📦', 外卖: '🍚', 代买: '🛍️', 其他: '📝' };

let idCounter = 0;

const store = {
    list() {
        return safely(() => {
            const me = currentName();
            return { data: readTasks().map(task => normalize(task, me)), error: null };
        });
    },

    create(payload) {
        return safely(() => {
            const row = toCreateRow(payload);
            if (!row.title) {
                return { data: null, error: INVALID_PAYLOAD };
            }
            const now = Date.now();
            const task = {
                id: createTaskId(now),
                title: row.title,
                type: row.type,
                icon: TYPE_ICON[row.type] || '📝',
                from: row.from,
                to: row.to,
                reward: row.reward,
                note: row.note,
                status: 'open',
                publisher: currentName(),
                taker: '',
                createdAt: now,
                updatedAt: now,
            };
            const tasks = readTasks();
            tasks.unshift(task);
            writeTasks(tasks);
            return { data: normalize(task, currentName()), error: null };
        });
    },

    // 接单：仅待接单、且不是自己发布的任务可接。第二参数保留兼容，实际用当前用户身份。
    take(id) {
        return changeStatus(id, 'take');
    },

    // 完成：仅接单人可标记完成。
    finish(id) {
        return changeStatus(id, 'finish');
    },

    // 放弃接单：仅接单人可把进行中的任务退回待接单，让状态流转可以反悔。
    giveUp(id) {
        return changeStatus(id, 'giveup');
    },

    // 删除：仅发布人可删除自己的任务。
    remove(id) {
        if (isInvalidId(id)) {
            return Promise.resolve({ data: null, error: INVALID_ID });
        }
        return safely(() => {
            const me = currentName();
            const tasks = readTasks();
            const target = findById(tasks, String(id));
            if (!target || target.publisher !== me) {
                return { data: null, error: NOT_FOUND_OR_FORBIDDEN };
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

function changeStatus(id, action) {
    if (isInvalidId(id)) {
        return Promise.resolve({ data: null, error: INVALID_ID });
    }
    return safely(() => {
        const me = currentName();
        const tasks = readTasks();
        const index = findIndexById(tasks, String(id));
        if (index === -1) {
            return { data: null, error: NOT_FOUND_OR_FORBIDDEN };
        }
        const current = tasks[index];
        const isMyTake = current.taker === me || current.taker === ME_MARKER;
        if (action === 'take') {
            if (current.status !== 'open' || current.publisher === me) {
                return { data: null, error: STATUS_ERROR };
            }
            current.status = 'doing';
            current.taker = me;
        } else if (action === 'giveup') {
            if (current.status !== 'doing' || !isMyTake) {
                return { data: null, error: STATUS_ERROR };
            }
            current.status = 'open';
            current.taker = '';
        } else {
            if (current.status !== 'doing' || !isMyTake) {
                return { data: null, error: STATUS_ERROR };
            }
            current.status = 'done';
        }
        current.updatedAt = Date.now();
        tasks[index] = current;
        writeTasks(tasks);
        return { data: normalize(current, me), error: null };
    });
}

function toCreateRow(payload) {
    const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const title = typeof source.title === 'string' ? source.title.trim() : '';
    const type = typeof source.type === 'string' && source.type ? source.type : '其他';
    return {
        title,
        type,
        from: typeof source.from === 'string' ? source.from.trim() : '',
        to: typeof source.to === 'string' ? source.to.trim() : '',
        reward: typeof source.reward === 'string' ? source.reward.trim() : '',
        note: typeof source.note === 'string' ? source.note.trim() : '',
    };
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
    return migrateLegacySeed(value.filter(isStoredTask).sort((left, right) => right.updatedAt - left.updatedAt));
}

// 兼容已经种下旧数据的设备：把种子任务里写死的接单人换成 __ME__ 标记。
function migrateLegacySeed(tasks) {
    let changed = false;
    tasks.forEach(task => {
        if (typeof task.id === 'string' && task.id.indexOf('seed-') === 0 && task.taker === DEFAULT_NAME) {
            task.taker = ME_MARKER;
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
    const route = estimate(item.from || '', item.to || '');
    // 把种子任务的 __ME__ 标记换成当前用户，保证改昵称后仍是"我接的单"。
    const takerName = item.taker === ME_MARKER ? me : (item.taker || '');
    return {
        id: String(item.id),
        title: item.title,
        type: item.type,
        icon: item.icon || TYPE_ICON[item.type] || '📝',
        from: item.from || '',
        to: item.to || '',
        reward: item.reward || '',
        note: item.note || '',
        status: item.status,
        statusLabel: STATUS_LABEL[item.status] || '待接单',
        publisher: item.publisher === me ? '我' : (item.publisher || ''),
        taker: takerName === me ? '我' : takerName,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        distanceM: route.distanceM,
        distanceText: route.distanceText,
        minutes: route.minutes,
        etaText: route.etaText,
    };
}

function buildSeeds() {
    const now = Date.now();
    const seeds = [
        {
            title: '菜鸟驿站取快递', type: '快递', from: '菜鸟驿站', to: '3 号宿舍楼',
            reward: '2 元', note: '快递有点重，麻烦帮忙送上楼～', publisher: '小明', status: 'open', taker: '',
        },
        {
            title: '食堂带一份午饭', type: '外卖', from: '第一食堂', to: '图书馆',
            reward: '请喝奶茶', note: '不要辣，谢谢！', publisher: '小红', status: 'open', taker: '',
        },
        {
            title: '取高铁站的演出票', type: '快递', from: '武汉火车站', to: '3 号宿舍楼',
            reward: '30 元', note: '跨城急件，辛苦跑一趟，重酬答谢！', publisher: '阿强', status: 'open', taker: '',
        },
        {
            title: '帮忙打印复习资料', type: '其他', from: '校园文印店', to: '教学楼 A 座',
            reward: '5 元', note: '双面打印 20 页', publisher: '小美', status: 'open', taker: '',
        },
        {
            title: '代买一瓶矿泉水', type: '代买', from: '校园便利店', to: '操场',
            reward: '1 元', note: '', publisher: '小丽', status: 'doing', taker: ME_MARKER,
        },
    ];
    return seeds.map((seed, index) => ({
        id: 'seed-' + String(index + 1),
        title: seed.title,
        type: seed.type,
        icon: TYPE_ICON[seed.type] || '📝',
        from: seed.from,
        to: seed.to,
        reward: seed.reward,
        note: seed.note,
        status: seed.status,
        publisher: seed.publisher,
        taker: seed.taker,
        createdAt: now - (index + 1) * 600000,
        updatedAt: now - (index + 1) * 600000,
    }));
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
    if (typeof id === 'string') {
        return id.trim() === '';
    }
    if (typeof id === 'number') {
        return !Number.isFinite(id);
    }
    return true;
}

module.exports = { store, STATUS_LABEL, TYPE_ICON };
