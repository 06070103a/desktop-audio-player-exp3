const { store } = require('../../utils/errand-store');
const request = require('../../utils/request');
const { PLACES } = require('../../utils/geo');

const TYPES = ['快递', '外卖', '代买', '其他'];
const DRAFT_KEY = 'campus_errand_draft';
const MAX_IMAGES = 3;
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
        contact: '',
        note: '',
        images: [],
        formError: '',
        errorRetryable: false,
        fieldErrors: { title: '', from: '', to: '', reward: '', contact: '' },
        submitting: false,
        uploading: false,
        draftSaved: false,
    },

    onShow() {
        this.restore();
    },

    restore() {
        const user = getApp().getCurrentUser();
        if (!user) {
            this.setData({ authState: 'signed-out' });
            return;
        }
        this.setData({ authState: 'signed-in' });
        this.loadDraft();
    },

    onSignedIn() {
        this.restore();
    },

    // 断网或意外退出时，表单字段与已上传的文件标识都保存在本地草稿中。
    loadDraft() {
        try {
            const draft = wx.getStorageSync(DRAFT_KEY);
            if (draft && typeof draft === 'object') {
                this.setData({
                    typeIndex: Number(draft.typeIndex) || 0,
                    title: draft.title || '',
                    from: draft.from || '',
                    to: draft.to || '',
                    reward: draft.reward || '',
                    contact: draft.contact || '',
                    note: draft.note || '',
                    images: Array.isArray(draft.images) ? draft.images : [],
                    draftSaved: true,
                });
            }
        } catch (error) {
            // 忽略
        }
    },

    saveDraft() {
        const d = this.data;
        try {
            wx.setStorageSync(DRAFT_KEY, {
                typeIndex: d.typeIndex,
                title: d.title,
                from: d.from,
                to: d.to,
                reward: d.reward,
                contact: d.contact,
                note: d.note,
                images: d.images,
            });
            this.setData({ draftSaved: true });
        } catch (error) {
            // 忽略
        }
    },

    clearDraft() {
        try {
            wx.removeStorageSync(DRAFT_KEY);
        } catch (error) {
            // 忽略
        }
        this.setData({ draftSaved: false });
    },

    handleInput(event) {
        const field = event.currentTarget.dataset.field;
        if (!field) return;
        const update = {};
        update[field] = event.detail.value;
        update['fieldErrors.' + field] = '';
        update.formError = '';
        this.setData(update, () => this.saveDraft());
    },

    handleTypeChange(event) {
        this.setData({ typeIndex: event.detail.value }, () => this.saveDraft());
    },

    handleQuickPlace(event) {
        const field = event.currentTarget.dataset.field;
        const name = event.currentTarget.dataset.name;
        if (field !== 'from' && field !== 'to') return;
        const update = {};
        update[field] = name;
        update['fieldErrors.' + field] = '';
        update.formError = '';
        this.setData(update, () => this.saveDraft());
    },

    // 选图 → 上传/保存 → 回显缩略图 → 随表单提交文件标识（不传临时路径）。
    handleChooseImage() {
        if (this.data.uploading || this.data.images.length >= MAX_IMAGES) return;
        wx.chooseMedia({
            count: MAX_IMAGES - this.data.images.length,
            mediaType: ['image'],
            sourceType: ['album', 'camera'],
            success: res => {
                const files = res.tempFiles || [];
                this.uploadImages(files.map(file => file.tempFilePath));
            },
            fail: err => {
                if (err.errMsg && err.errMsg.indexOf('cancel') !== -1) return;
                this.setData({ formError: '选图失败，请重试', errorRetryable: false });
            },
        });
    },

    uploadImages(paths) {
        if (!paths || paths.length === 0) return;
        this.setData({ uploading: true, formError: '' });
        Promise.all(paths.map(path => request.uploadFile(path))).then(results => {
            const uploaded = [];
            const failed = results.some(item => item.error);
            results.forEach(item => {
                if (!item.error && item.data) uploaded.push(item.data);
            });
            const images = this.data.images.concat(uploaded).slice(0, MAX_IMAGES);
            this.setData({ images, uploading: false }, () => this.saveDraft());
            if (failed) {
                this.setData({ formError: '部分图片上传失败，请重新选择', errorRetryable: false });
            } else {
                wx.showToast({ title: '图片已上传', icon: 'success', duration: 800 });
            }
        });
    },

    handleRemoveImage(event) {
        const index = Number(event.currentTarget.dataset.index);
        const images = this.data.images.filter((item, i) => i !== index);
        this.setData({ images }, () => this.saveDraft());
    },

    handleSubmit() {
        if (this.data.submitting || this.data.authState !== 'signed-in') return;
        const validation = this.validate();
        if (!validation.valid) {
            this.setData({
                formError: validation.summary,
                errorRetryable: false,
                fieldErrors: validation.fieldErrors,
            });
            return;
        }

        const values = {
            title: this.data.title.trim(),
            type: TYPES[Number(this.data.typeIndex)],
            from: this.data.from.trim(),
            to: this.data.to.trim(),
            reward: Number(this.data.reward),
            contact: this.data.contact.trim(),
            note: this.data.note.trim(),
            images: this.data.images.map(item => ({ fileId: item.fileId, url: item.url })),
        };

        this.setData({ submitting: true, formError: '', errorRetryable: false });
        store.create(values).then(result => {
            if (result.error) {
                this.setData({
                    formError: result.error.message || '发布失败，请重试',
                    errorRetryable: !!result.error.code && result.error.code !== 'INVALID_REWARD'
                        && result.error.code !== 'INVALID_CONTACT' && result.error.code !== 'INVALID_PAYLOAD'
                        && result.error.code !== 'INVALID_LOCATION',
                    submitting: false,
                });
                return;
            }
            wx.showToast({ title: '发布成功', icon: 'success' });
            this.resetForm();
            this.clearDraft();
            wx.switchTab({ url: '/pages/orders/orders' });
        });
    },

    handleRetrySubmit() {
        this.handleSubmit();
    },

    validate() {
        const fieldErrors = { title: '', from: '', to: '', reward: '', contact: '' };
        if (this.data.title.trim() === '') {
            fieldErrors.title = '请输入任务标题';
        }
        if (this.data.from.trim() === '' && this.data.to.trim() === '') {
            fieldErrors.from = '至少填写一个地点';
            fieldErrors.to = '至少填写一个地点';
        }
        if (this.data.contact.trim() === '') {
            fieldErrors.contact = '请填写联系方式';
        }
        const reward = Number(this.data.reward);
        if (this.data.reward.trim() === '' || !Number.isFinite(reward) || reward <= 0) {
            fieldErrors.reward = '酬劳需为大于 0 的数值';
        }
        const summary = fieldErrors.title || fieldErrors.from || fieldErrors.contact || fieldErrors.reward || '';
        return { valid: summary === '', summary, fieldErrors };
    },

    resetForm() {
        this.setData({
            typeIndex: 0,
            title: '',
            from: '',
            to: '',
            reward: '',
            contact: '',
            note: '',
            images: [],
            fieldErrors: { title: '', from: '', to: '', reward: '', contact: '' },
            formError: '',
            errorRetryable: false,
            submitting: false,
            uploading: false,
            draftSaved: false,
        });
    },
});
