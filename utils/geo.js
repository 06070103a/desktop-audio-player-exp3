// 校园跑腿 - 地点坐标与送达估算工具（课堂作业演示用）
// 坐标采用 GCJ-02（火星坐标），底图由微信小程序 map 组件提供（腾讯地图）。
// 距离用球面直线距离 × 绕路系数估算，时间为骑行估算，均非真实导航结果。

// 校园地点库（示例坐标，集中在某大学校园附近，GCJ-02）
const PLACES = [
    { name: '菜鸟驿站', lat: 30.53920, lng: 114.36680, keywords: ['驿站', '快递', '取件', '包裹'] },
    { name: '第一食堂', lat: 30.53760, lng: 114.36450, keywords: ['食堂', '餐厅', '午饭', '午餐', '晚饭', '带饭'] },
    { name: '图书馆', lat: 30.54010, lng: 114.36390, keywords: ['图书馆', '自习'] },
    { name: '教学楼A座', lat: 30.53880, lng: 114.36280, keywords: ['教学楼', '教室', 'A座', '上课'] },
    { name: '3号宿舍楼', lat: 30.53650, lng: 114.36620, keywords: ['宿舍', '寝室', '宿舍楼'] },
    { name: '校园便利店', lat: 30.53790, lng: 114.36730, keywords: ['便利店', '超市', '商店', '小卖部'] },
    { name: '操场', lat: 30.53580, lng: 114.36340, keywords: ['操场', '运动场', '体育馆', '跑步'] },
    { name: '校园文印店', lat: 30.53950, lng: 114.36550, keywords: ['文印', '打印', '复印', '资料'] },
    // 远距离地标（校园外，用于演示跨城配送估算）
    { name: '东湖风景区', lat: 30.54500, lng: 114.40600, keywords: ['东湖', '风景区', '磨山'] },
    { name: '楚河汉街', lat: 30.55200, lng: 114.34300, keywords: ['汉街', '楚河', '万达广场', '商业街'] },
    { name: '武汉火车站', lat: 30.61000, lng: 114.43900, keywords: ['火车站', '高铁站', '武汉站'] },
    { name: '黄鹤楼', lat: 30.54500, lng: 114.30700, keywords: ['黄鹤楼', '蛇山', '长江大桥'] },
    { name: '光谷广场', lat: 30.50800, lng: 114.40800, keywords: ['光谷', '步行街', '光谷广场'] },
];

const CENTER = { lat: 30.53800, lng: 114.36500 };
const DETOUR_FACTOR = 1.3;      // 绕路系数：实际路程约为直线距离的 1.3 倍
const RIDE_SPEED = 3.6;        // 骑行速度（米/秒），约 13 km/h
const PICKUP_BUFFER = 2;       // 取件/交接缓冲（分钟）

// 地点文字 -> 坐标。命中地点库用库内坐标；否则用字符串哈希映射到校园内稳定坐标。
function locate(text) {
    const name = typeof text === 'string' ? text.trim() : '';
    for (let i = 0; i < PLACES.length; i += 1) {
        const place = PLACES[i];
        if (name.indexOf(place.name) >= 0) {
            return { lat: place.lat, lng: place.lng, label: place.name };
        }
        for (let j = 0; j < place.keywords.length; j += 1) {
            if (name.indexOf(place.keywords[j]) >= 0) {
                return { lat: place.lat, lng: place.lng, label: place.name };
            }
        }
    }
    // 兜底：稳定哈希，保证同一地点文字每次都落在同一位置
    let hash = 0;
    for (let k = 0; k < name.length; k += 1) {
        hash = (hash * 31 + name.charCodeAt(k)) % 100000;
    }
    const lat = CENTER.lat + ((hash % 80) - 40) / 10000;
    const lng = CENTER.lng + ((Math.floor(hash / 80) % 100) - 50) / 10000;
    return { lat: lat, lng: lng, label: name || '未填写地点' };
}

// 球面直线距离（米）
function haversine(a, b) {
    const R = 6371000;
    const toRad = value => value * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// 估算送达信息。from/to 为地点文字，直接传 fromPoint/toPoint 可复用坐标。
function estimate(fromText, toText) {
    const from = locate(fromText);
    const to = locate(toText);
    const straight = haversine(from, to);
    const meters = Math.round(straight * DETOUR_FACTOR);
    const minutes = Math.max(3, Math.ceil(meters / RIDE_SPEED / 60) + PICKUP_BUFFER);

    return {
        from: from,
        to: to,
        distanceM: meters,
        distanceText: formatDistance(meters),
        minutes: minutes,
        etaText: '约 ' + minutes + ' 分钟',
    };
}

function formatDistance(meters) {
    if (meters < 1000) {
        return '约 ' + meters + ' m';
    }
    return '约 ' + (meters / 1000).toFixed(1) + ' km';
}

module.exports = { estimate, locate, PLACES, CENTER };
