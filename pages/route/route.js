// 地图路线页：展示取件点到送达点的标记与连线，以及估算距离/送达时间。
// 底图由微信小程序 map 组件提供（腾讯地图，GCJ-02 坐标），不涉及真实导航或 API key。

const { estimate, CENTER } = require('../../utils/geo');

Page({
    data: {
        from: '',
        to: '',
        distanceText: '',
        etaText: '',
        centerLat: CENTER.lat,
        centerLng: CENTER.lng,
        scale: 16,
        markers: [],
        polyline: [],
        includePoints: [],
    },

    onLoad(options) {
        const from = typeof options.from === 'string' ? decodeURIComponent(options.from) : '';
        const to = typeof options.to === 'string' ? decodeURIComponent(options.to) : '';
        const route = estimate(from, to);

        const markers = [
            {
                id: 1,
                latitude: route.from.lat,
                longitude: route.from.lng,
                callout: {
                    content: '取件 · ' + route.from.label,
                    color: '#1769e0',
                    fontSize: 12,
                    padding: 8,
                    borderRadius: 8,
                    display: 'ALWAYS',
                },
                iconPath: '/assets/marker-start.png',
                width: 28,
                height: 28,
            },
            {
                id: 2,
                latitude: route.to.lat,
                longitude: route.to.lng,
                callout: {
                    content: '送达 · ' + route.to.label,
                    color: '#e8590c',
                    fontSize: 12,
                    padding: 8,
                    borderRadius: 8,
                    display: 'ALWAYS',
                },
                iconPath: '/assets/marker-end.png',
                width: 28,
                height: 28,
            },
        ];

        this.setData({
            from: from || '未填写',
            to: to || '未填写',
            distanceText: route.distanceText,
            etaText: route.etaText,
            centerLat: (route.from.lat + route.to.lat) / 2,
            centerLng: (route.from.lng + route.to.lng) / 2,
            markers: markers,
            polyline: [{
                points: [
                    { latitude: route.from.lat, longitude: route.from.lng },
                    { latitude: route.to.lat, longitude: route.to.lng },
                ],
                color: '#1769e0',
                width: 5,
                dottedLine: true,
                arrowLine: false,
            }],
            includePoints: [
                { latitude: route.from.lat, longitude: route.from.lng },
                { latitude: route.to.lat, longitude: route.to.lng },
            ],
        });
    },

    handleBack() {
        wx.navigateBack();
    },
});
