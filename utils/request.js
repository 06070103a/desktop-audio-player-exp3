// 校园跑腿 - 统一请求与文件上传模块
// 两种运行模式：
//   1) 本地模拟模式（默认，baseURL 为空）：数据走 utils/errand-store.js 的本地缓存；
//      uploadFile 使用 wx.getFileSystemManager().saveFile 持久化临时图片，返回 local:// 文件标识。
//   2) 后端联调模式：调用 setBaseUrl('https://...') 后，统一携带 baseURL、header、
//      Authorization 凭证与 timeout，并拦截 401/500/网络异常。
// 所有方法统一返回 Promise<{ data, error }>，不 reject，便于页面用同一套三类状态处理。

const BASE_KEY = 'campus_errand_api_base';
const TOKEN_KEY = 'campus_errand_token';
// 仅供测试用的故障注入开关（T08 断网提交验证）：见 setMockFailure / getMockFailure。
const MOCK_ERROR_KEY = 'campus_errand_mock_error';
const DEFAULT_TIMEOUT = 10000;

const ERRORS = {
    UNAUTHORIZED: { code: 'UNAUTHORIZED', message: '登录状态已失效，请重新授权' },
    SERVER_ERROR: { code: 'SERVER_ERROR', message: '服务暂时异常，请稍后重试' },
    NETWORK_ERROR: { code: 'NETWORK_ERROR', message: '网络异常，内容已本地保存，请重试' },
    TIMEOUT: { code: 'TIMEOUT', message: '请求超时，请检查网络后重试' },
    UPLOAD_FAIL: { code: 'UPLOAD_FAIL', message: '图片上传失败，请重新选择' },
};

function getBaseUrl() {
    try {
        return String(wx.getStorageSync(BASE_KEY) || '').trim().replace(/\/+$/, '');
    } catch (error) {
        return '';
    }
}

function setBaseUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    try {
        if (clean) {
            wx.setStorageSync(BASE_KEY, clean);
        } else {
            wx.removeStorageSync(BASE_KEY);
        }
    } catch (error) {
        // 忽略存储异常
    }
    return clean;
}

function isRemoteMode() {
    return getBaseUrl() !== '';
}

function getToken() {
    try {
        return String(wx.getStorageSync(TOKEN_KEY) || '');
    } catch (error) {
        return '';
    }
}

function setToken(token) {
    try {
        if (token) {
            wx.setStorageSync(TOKEN_KEY, String(token));
        } else {
            wx.removeStorageSync(TOKEN_KEY);
        }
    } catch (error) {
        // 忽略
    }
}

function setMockFailure(code) {
    try {
        if (code) {
            wx.setStorageSync(MOCK_ERROR_KEY, String(code));
        } else {
            wx.removeStorageSync(MOCK_ERROR_KEY);
        }
    } catch (error) {
        // 忽略
    }
}

function getMockFailure() {
    try {
        return String(wx.getStorageSync(MOCK_ERROR_KEY) || '');
    } catch (error) {
        return '';
    }
}

function buildHeader(extra) {
    const header = Object.assign({
        'Content-Type': 'application/json',
    }, extra || {});
    const token = getToken();
    if (token) {
        header.Authorization = 'Bearer ' + token;
    }
    return header;
}

function normalizeError(status, rawError) {
    if (status === 401) {
        setToken('');
        return ERRORS.UNAUTHORIZED;
    }
    if (status === 500 || status === 502 || status === 503) {
        return ERRORS.SERVER_ERROR;
    }
    if (rawError && rawError.errMsg && rawError.errMsg.indexOf('timeout') !== -1) {
        return ERRORS.TIMEOUT;
    }
    if (rawError && rawError.errMsg && rawError.errMsg.indexOf('fail') !== -1) {
        return ERRORS.NETWORK_ERROR;
    }
    return { code: 'REQUEST_ERROR', message: (rawError && rawError.errMsg) || '请求失败，请重试' };
}

// 统一请求入口：baseURL + header + Authorization + timeout + 响应拦截。
function request(options) {
    const opts = options || {};
    const base = getBaseUrl();
    if (!base) {
        return Promise.resolve({ data: null, error: null, local: true });
    }
    const mockCode = getMockFailure();
    if (mockCode) {
        return Promise.resolve({ data: null, error: ERRORS[mockCode] || ERRORS.NETWORK_ERROR });
    }
    const url = /^https?:\/\//.test(opts.url || '') ? opts.url : base + (opts.url || '');
    return new Promise(resolve => {
        wx.request({
            url,
            method: opts.method || 'GET',
            data: opts.data || {},
            header: buildHeader(opts.header),
            timeout: opts.timeout || DEFAULT_TIMEOUT,
            success(res) {
                const status = Number(res.statusCode) || 0;
                if (status >= 200 && status < 300) {
                    const body = res.data;
                    // 约定后端统一返回 { code, data, message }，也兼容直接返回业务对象。
                    if (body && typeof body === 'object' && 'code' in body) {
                        if (Number(body.code) === 0 || Number(body.code) === 200) {
                            resolve({ data: body.data, error: null });
                        } else {
                            resolve({
                                data: null,
                                error: { code: String(body.code), message: body.message || '请求失败' },
                            });
                        }
                    } else {
                        resolve({ data: body, error: null });
                    }
                } else {
                    resolve({ data: null, error: normalizeError(status, null) });
                }
            },
            fail(err) {
                resolve({ data: null, error: normalizeError(0, err) });
            },
        });
    });
}

// 图片上传：联调模式上传到 baseURL + '/upload'，本地模式保存到用户目录并返回 local:// 标识。
// 表单只提交文件标识与回显 URL，不传 chooseMedia 的临时路径。
function uploadFile(tempFilePath) {
    if (!tempFilePath) {
        return Promise.resolve({ data: null, error: ERRORS.UPLOAD_FAIL });
    }
    const mockCode = getMockFailure();
    if (mockCode) {
        return Promise.resolve({ data: null, error: ERRORS[mockCode] || ERRORS.NETWORK_ERROR });
    }
    const base = getBaseUrl();
    if (base) {
        return new Promise(resolve => {
            wx.uploadFile({
                url: base + '/upload',
                filePath: tempFilePath,
                name: 'file',
                header: buildHeader(),
                success(res) {
                    if (res.statusCode === 401) {
                        setToken('');
                        resolve({ data: null, error: ERRORS.UNAUTHORIZED });
                        return;
                    }
                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        resolve({ data: null, error: normalizeError(res.statusCode, null) });
                        return;
                    }
                    try {
                        const body = JSON.parse(res.data);
                        const payload = body && body.data ? body.data : body;
                        resolve({
                            data: {
                                fileId: payload.fileId || payload.url || String(Date.now()),
                                url: payload.url || tempFilePath,
                                remote: true,
                            },
                            error: null,
                        });
                    } catch (error) {
                        resolve({ data: null, error: ERRORS.SERVER_ERROR });
                    }
                },
                fail(err) {
                    resolve({ data: null, error: normalizeError(0, err) });
                },
            });
        });
    }

    return new Promise(resolve => {
        wx.getFileSystemManager().saveFile({
            tempFilePath,
            success(res) {
                resolve({
                    data: {
                        fileId: 'local://' + res.savedFilePath,
                        url: res.savedFilePath,
                        remote: false,
                    },
                    error: null,
                });
            },
            fail() {
                // saveFile 失败时退化为临时路径回显，仍返回稳定的文件标识
                resolve({
                    data: { fileId: 'local://' + tempFilePath, url: tempFilePath, remote: false },
                    error: null,
                });
            },
        });
    });
}

module.exports = {
    ERRORS,
    DEFAULT_TIMEOUT,
    getBaseUrl,
    setBaseUrl,
    isRemoteMode,
    getToken,
    setToken,
    setMockFailure,
    getMockFailure,
    buildHeader,
    request,
    uploadFile,
};
