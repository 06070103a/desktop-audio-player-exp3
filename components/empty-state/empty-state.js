// 空态 / 加载态 / 失败态统一组件：由状态与文案属性驱动，失败时回传 retry 事件。
Component({
    properties: {
        state: { type: String, value: 'empty' },
        title: { type: String, value: '暂无数据' },
        description: { type: String, value: '' },
        icon: { type: String, value: '○' },
    },
    methods: {
        onRetry() {
            this.triggerEvent('retry');
        },
    },
});
