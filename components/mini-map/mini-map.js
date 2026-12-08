// 自制小地图组件：用纯 view + CSS 画一个示意路线图，不依赖地图 SDK。
// 按两点经纬度自适应算出在画布上的百分比坐标，画网格底、起终点圆点和虚线连线。
// 距离/时间文案复用 utils/geo.js 的估算，和列表/地图页保持一致。

const { estimate } = require('../../utils/geo');

Component({
    properties: {
        from: { type: String, value: '' },
        to: { type: String, value: '' },
        // 容器高/宽比例，用于换算角度与线长，避免视觉变形
        aspect: { type: Number, value: 0.9 },
    },

    data: {
        startX: 50,
        startY: 68,
        endX: 50,
        endY: 32,
        lineLeft: 50,
        lineTop: 68,
        lineWidth: 36,
        lineAngle: 0,
        distanceText: '',
        etaText: '',
        startLabel: '',
        endLabel: '',
    },

    observers: {
        'from, to, aspect': function (from, to, aspect) {
            this.render(from, to, aspect);
        },
    },

    methods: {
        render(from, to, aspect) {
            const route = estimate(from || '', to || '');
            const a = route.from;
            const b = route.to;

            const ratio = aspect > 0 ? aspect : 0.9;
            const midLat = (a.lat + b.lat) / 2;
            const midLng = (a.lng + b.lng) / 2;
            const cosLat = Math.cos(midLat * Math.PI / 180);

            // 以"等效米"为尺度：纬度差直接算，经度差乘 cos(纬度)
            const dLat = b.lat - a.lat;
            const dLngEq = (b.lng - a.lng) * cosLat;
            let span = Math.max(Math.abs(dLat), Math.abs(dLngEq));
            if (span < 0.0008) {
                span = 0.0008;
            }
            span = span * 1.5; // 留白，避免点贴边

            const aLngOffset = (a.lng - midLng) * cosLat;
            const bLngOffset = (b.lng - midLng) * cosLat;
            const aLatOffset = a.lat - midLat;
            const bLatOffset = b.lat - midLat;

            // X 用同一跨度；Y 按容器高宽比放大，保证形状不变形
            const toX = offset => 50 + (offset / span) * 42;
            const toY = offset => 50 - (offset / span) * (42 / ratio);

            const sx = clamp(toX(aLngOffset), 10, 90);
            const sy = clamp(toY(aLatOffset), 10, 90);
            const ex = clamp(toX(bLngOffset), 10, 90);
            const ey = clamp(toY(bLatOffset), 10, 90);

            const dx = ex - sx;
            const dy = (ey - sy) * ratio; // 换算成等宽像素下的位移
            const length = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx) * 180 / Math.PI;

            this.setData({
                startX: sx,
                startY: sy,
                endX: ex,
                endY: ey,
                lineLeft: sx,
                lineTop: sy,
                lineWidth: length,
                lineAngle: angle,
                distanceText: route.distanceText,
                etaText: route.etaText,
                startLabel: route.from.label,
                endLabel: route.to.label,
            });
        },
    },
});

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}
