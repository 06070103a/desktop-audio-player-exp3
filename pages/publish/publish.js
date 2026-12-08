const { store } = require('../../utils/errand-store');
const { PLACES } = require('../../utils/geo');

const TYPES = ['快递', '外卖', '代买', '其他'];
// 校园内常用地点做快捷标签，远距离地标仍可手动输入（geo.js 支持关键词识别）。
const QUICK_PLACES = PLACES.slice(0, 8).map(place => place.name);

Page({
    data: {
        authState: 'checking',
        types: TYPES,
        quickPlaces: QUICK_PLACES,
        typeIndex: 0,
        title: '',
        from: '',
        to: '',
        reward: '',
        note: '',
        formError: '',
        fieldErrors: {
            title: '',
            from: '',
            to: '',
        },
        submitting: false,
    },

    onShow() {
        this.restore();
    },

    restore() {
        const user = getApp().getCurrentUser();
        this.setData({ authState: user ? 'signed-in' : 'signed-out' });
    },

    onSignedIn() {
        this.restore();
    },

    handleInput(event) {
        const field = event.currentTarget.dataset.field;
        if (!field) {
            return;
        }
        const update = {};
        update[field] = event.detail.value;
        update['fieldErrors.' + field] = '';
        update.formError = '';
        this.setData(update);
    },

    handleTypeChange(event) {
        this.setData({ typeIndex: event.detail.value });
    },

    // 点击常用地点标签：填进对应的输入框，并清掉该字段的错误提示。
    handleQuickPlace(event) {
        const field = event.currentTarget.dataset.field;
        const name = event.currentTarget.dataset.name;
        if (field !== 'from' && field !== 'to') {
            return;
        }
        const update = {};
        update[field] = name;
        update['fieldErrors.' + field] = '';
        update.formError = '';
        this.setData(update);
    },

    handleSubmit() {
        if (this.data.submitting || this.data.authState !== 'signed-in') {
            return;
        }
        const validation = this.validate();
        if (!validation.valid) {
            this.setData({
                formError: validation.summary,
                fieldErrors: validation.fieldErrors,
            });
            return;
        }

        const values = {
            title: this.data.title.trim(),
            type: TYPES[Number(this.data.typeIndex)],
            from: this.data.from.trim(),
            to: this.data.to.trim(),
            reward: this.data.reward.trim(),
            note: this.data.note.trim(),
        };

        this.setData({ submitting: true, formError: '' });

        store.create(values).then(result => {
            if (result.error) {
                this.setData({
                    formError: result.error.message || '发布失败，请重试',
                    submitting: false,
                });
                return;
            }
            wx.showToast({ title: '发布成功', icon: 'success' });
            this.resetForm();
            wx.switchTab({ url: '/pages/index/index' });
        });
    },

    validate() {
        const fieldErrors = { title: '', from: '', to: '' };
        if (this.data.title.trim() === '') {
            fieldErrors.title = '请输入任务标题';
        }
        if (this.data.from.trim() === '') {
            fieldErrors.from = '请输入取件地点';
        }
        if (this.data.to.trim() === '') {
            fieldErrors.to = '请输入送达地点';
        }
        const summary = fieldErrors.title || fieldErrors.from || fieldErrors.to || '';
        return { valid: summary === '', summary, fieldErrors };
    },

    resetForm() {
        this.setData({
            typeIndex: 0,
            title: '',
            from: '',
            to: '',
            reward: '',
            note: '',
            fieldErrors: { title: '', from: '', to: '' },
            submitting: false,
        });
    },
});
