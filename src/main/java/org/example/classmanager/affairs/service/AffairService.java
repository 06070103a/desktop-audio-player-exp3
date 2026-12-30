package org.example.classmanager.affairs.service;

import org.example.classmanager.affairs.dao.AffairDao;

import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 业务逻辑层：负责参数校验、业务规则与身份归属处理，
 * 不直接编写 SQL，也不处理 HTTP 协议细节。
 */
public final class AffairService {

    public static final Set<String> TYPES = Set.of("通知", "请假", "活动报名", "值日安排");
    public static final Set<String> STATUSES = Set.of("待处理", "进行中", "已完成");

    public static class ValidationException extends Exception {
        public ValidationException(String message) { super(message); }
    }

    public static class NotFoundException extends Exception {
        public NotFoundException(String message) { super(message); }
    }

    private AffairService() {}

    public static Map<String, Object> validate(Map<String, Object> raw, boolean create) throws ValidationException {
        Object titleObj = raw.get("title");
        String title = titleObj == null ? "" : String.valueOf(titleObj).trim();
        if (title.isEmpty()) throw new ValidationException("标题不能为空");
        if (title.length() > 100) throw new ValidationException("标题长度不能超过 100 字");

        Object typeObj = raw.get("type");
        String type = typeObj == null ? "" : String.valueOf(typeObj).trim();
        if (type.isEmpty() || !TYPES.contains(type)) {
            throw new ValidationException("类型必须为：" + String.join(" / ", TYPES));
        }

        String description = raw.get("description") == null ? "" : String.valueOf(raw.get("description")).trim();
        if (description.length() > 2000) throw new ValidationException("描述长度不能超过 2000 字");

        String status;
        if (create) {
            Object s = raw.get("status");
            status = s == null || String.valueOf(s).isBlank() ? "待处理" : String.valueOf(s).trim();
        } else {
            Object s = raw.get("status");
            status = s == null || String.valueOf(s).isBlank() ? "待处理" : String.valueOf(s).trim();
        }
        if (!STATUSES.contains(status)) {
            throw new ValidationException("状态必须为：" + String.join(" / ", STATUSES));
        }

        Map<String, Object> clean = new LinkedHashMap<>();
        clean.put("title", title);
        clean.put("description", description);
        clean.put("type", type);
        clean.put("status", status);
        return clean;
    }

    public static List<Map<String, Object>> list(String status, String keyword) throws SQLException, ValidationException {
        if (status != null && !status.isBlank() && !STATUSES.contains(status)) {
            throw new ValidationException("未知状态：" + status);
        }
        return AffairDao.list(status, keyword);
    }

    public static Map<String, Object> get(int id) throws SQLException, NotFoundException {
        Map<String, Object> one = AffairDao.findById(id);
        if (one == null) throw new NotFoundException("事务不存在，id=" + id);
        return one;
    }

    /** publisherId 必须来自服务端会话，禁止由前端表单传入或写死为 1。 */
    public static Map<String, Object> create(Map<String, Object> raw, int publisherId)
            throws SQLException, ValidationException {
        Map<String, Object> clean = validate(raw, true);
        int id = AffairDao.insert(clean, publisherId);
        return AffairDao.findById(id);
    }

    public static Map<String, Object> update(int id, Map<String, Object> raw)
            throws SQLException, ValidationException, NotFoundException {
        Map<String, Object> clean = validate(raw, false);
        if (!AffairDao.update(id, clean)) throw new NotFoundException("事务不存在，id=" + id);
        return AffairDao.findById(id);
    }

    public static void delete(int id) throws SQLException, NotFoundException {
        if (!AffairDao.delete(id)) throw new NotFoundException("事务不存在，id=" + id);
    }

    public static Map<String, Object> addComment(int affairId, int userId, String content)
            throws SQLException, ValidationException, NotFoundException {
        if (AffairDao.findById(affairId) == null) throw new NotFoundException("事务不存在，id=" + affairId);
        String text = content == null ? "" : content.trim();
        if (text.isEmpty()) throw new ValidationException("评论内容不能为空");
        if (text.length() > 500) throw new ValidationException("评论长度不能超过 500 字");
        int id = AffairDao.addComment(affairId, userId, text);
        for (Map<String, Object> c : AffairDao.comments(affairId)) {
            if (((Number) c.get("id")).intValue() == id) return c;
        }
        return Map.of("id", id, "affairId", affairId, "content", text);
    }
}
