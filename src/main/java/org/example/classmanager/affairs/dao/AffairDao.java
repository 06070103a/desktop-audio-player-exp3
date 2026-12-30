package org.example.classmanager.affairs.dao;

import org.example.classmanager.affairs.db.AppDb;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 数据访问层：只负责 SQL 读写与结果集映射，不处理业务规则。 */
public final class AffairDao {

    private AffairDao() {}

    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getInt("id"));
        m.put("title", rs.getString("title"));
        m.put("description", rs.getString("description"));
        m.put("type", rs.getString("type"));
        m.put("publisherId", rs.getInt("publisher_id"));
        m.put("publisher", rs.getString("publisher"));
        m.put("status", rs.getString("status"));
        m.put("createdAt", rs.getString("created_at"));
        m.put("updatedAt", rs.getString("updated_at"));
        return m;
    }

    private static final String SELECT = """
            SELECT a.*, u.name AS publisher FROM affairs a
            JOIN users u ON u.id = a.publisher_id
            """;

    public static List<Map<String, Object>> list(String status, String keyword) throws SQLException {
        StringBuilder sql = new StringBuilder(SELECT);
        List<Object> args = new ArrayList<>();
        List<String> where = new ArrayList<>();
        if (status != null && !status.isBlank()) {
            where.add("a.status = ?");
            args.add(status);
        }
        if (keyword != null && !keyword.isBlank()) {
            where.add("(a.title LIKE ? OR a.description LIKE ?)");
            args.add("%" + keyword + "%");
            args.add("%" + keyword + "%");
        }
        if (!where.isEmpty()) sql.append(" WHERE ").append(String.join(" AND ", where));
        sql.append(" ORDER BY a.id DESC");
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement(sql.toString())) {
            for (int i = 0; i < args.size(); i++) ps.setObject(i + 1, args.get(i));
            try (ResultSet rs = ps.executeQuery()) {
                List<Map<String, Object>> out = new ArrayList<>();
                while (rs.next()) out.add(row(rs));
                return out;
            }
        }
    }

    public static Map<String, Object> findById(int id) throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement(SELECT + " WHERE a.id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? row(rs) : null;
            }
        }
    }

    public static int insert(Map<String, Object> d, int publisherId) throws SQLException {
        String t = AppDb.now();
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("""
                 INSERT INTO affairs (title, description, type, publisher_id, status, created_at, updated_at)
                 VALUES (?,?,?,?,?,?,?)
                 """)) {
            ps.setString(1, String.valueOf(d.get("title")));
            ps.setString(2, String.valueOf(d.getOrDefault("description", "")));
            ps.setString(3, String.valueOf(d.get("type")));
            ps.setInt(4, publisherId);
            ps.setString(5, String.valueOf(d.getOrDefault("status", "待处理")));
            ps.setString(6, t);
            ps.setString(7, t);
            ps.executeUpdate();
            try (ResultSet rs = ps.getGeneratedKeys()) {
                return rs.next() ? rs.getInt(1) : 0;
            }
        }
    }

    public static boolean update(int id, Map<String, Object> d) throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("""
                 UPDATE affairs SET title=?, description=?, type=?, status=?, updated_at=? WHERE id=?
                 """)) {
            ps.setString(1, String.valueOf(d.get("title")));
            ps.setString(2, String.valueOf(d.getOrDefault("description", "")));
            ps.setString(3, String.valueOf(d.get("type")));
            ps.setString(4, String.valueOf(d.get("status")));
            ps.setString(5, AppDb.now());
            ps.setInt(6, id);
            return ps.executeUpdate() > 0;
        }
    }

    public static boolean delete(int id) throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("DELETE FROM affairs WHERE id = ?")) {
            ps.setInt(1, id);
            return ps.executeUpdate() > 0;
        }
    }

    public static List<Map<String, Object>> comments(int affairId) throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("""
                 SELECT c.id, c.affair_id AS affairId, c.content, c.created_at AS createdAt, u.name AS author
                 FROM affair_comments c JOIN users u ON u.id = c.user_id
                 WHERE c.affair_id = ? ORDER BY c.id ASC
                 """)) {
            ps.setInt(1, affairId);
            try (ResultSet rs = ps.executeQuery()) {
                List<Map<String, Object>> out = new ArrayList<>();
                while (rs.next()) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getInt("id"));
                    m.put("affairId", rs.getInt("affairId"));
                    m.put("author", rs.getString("author"));
                    m.put("content", rs.getString("content"));
                    m.put("createdAt", rs.getString("createdAt"));
                    out.add(m);
                }
                return out;
            }
        }
    }

    public static int addComment(int affairId, int userId, String content) throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("""
                 INSERT INTO affair_comments (affair_id, user_id, content, created_at) VALUES (?,?,?,?)
                 """)) {
            ps.setInt(1, affairId);
            ps.setInt(2, userId);
            ps.setString(3, content);
            ps.setString(4, AppDb.now());
            ps.executeUpdate();
            try (ResultSet rs = ps.getGeneratedKeys()) {
                return rs.next() ? rs.getInt(1) : 0;
            }
        }
    }

    public static List<Map<String, Object>> users() throws SQLException {
        try (Connection c = AppDb.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT id, username, name, role FROM users ORDER BY id");
             ResultSet rs = ps.executeQuery()) {
            List<Map<String, Object>> out = new ArrayList<>();
            while (rs.next()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", rs.getInt("id"));
                m.put("username", rs.getString("username"));
                m.put("name", rs.getString("name"));
                m.put("role", rs.getString("role"));
                out.add(m);
            }
            return out;
        }
    }

    public static Map<String, Object> counts() throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        try (Connection c = AppDb.getConnection();
             Statement st = c.createStatement()) {
            try (ResultSet rs = st.executeQuery("SELECT status, COUNT(*) AS n FROM affairs GROUP BY status")) {
                while (rs.next()) m.put(rs.getString("status"), rs.getInt("n"));
            }
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) AS n FROM users")) {
                rs.next(); m.put("users", rs.getInt("n"));
            }
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) AS n FROM affair_comments")) {
                rs.next(); m.put("comments", rs.getInt("n"));
            }
        }
        return m;
    }
}
