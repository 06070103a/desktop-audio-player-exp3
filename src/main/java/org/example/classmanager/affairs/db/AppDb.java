package org.example.classmanager.affairs.db;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * 班级事务扩展模块的数据访问入口。
 * 采用嵌入式 SQLite，连接路径可由环境变量 CLASS_AFFAIRS_DB 覆盖，
 * 首次访问时自动建表并写入种子数据，避免把数据库账号密码硬编码进源码。
 */
public final class AppDb {
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static volatile boolean initialized = false;

    private AppDb() {}

    public static String now() {
        return LocalDateTime.now().format(FMT);
    }

    public static Path defaultPath() {
        String custom = System.getenv("CLASS_AFFAIRS_DB");
        if (custom == null || custom.isBlank()) custom = System.getProperty("CLASS_AFFAIRS_DB");
        if (custom != null && !custom.isBlank()) return Paths.get(custom).toAbsolutePath();
        return Paths.get(System.getProperty("user.home"), ".classmanager", "class_affairs.db").toAbsolutePath();
    }

    public static Connection getConnection() throws SQLException {
        init();
        Path path = defaultPath();
        try {
            Files.createDirectories(path.getParent());
        } catch (Exception e) {
            throw new SQLException("无法创建数据库目录: " + path.getParent(), e);
        }
        Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
        try (Statement st = conn.createStatement()) {
            st.execute("PRAGMA foreign_keys = ON");
            st.execute("PRAGMA busy_timeout = 5000");
        }
        return conn;
    }

    static {
        // Tomcat 的 WebappClassLoader 可能不自动扫描 JDBC 驱动，显式注册一次
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException e) {
            throw new ExceptionInInitializerError("缺少 sqlite-jdbc 驱动：" + e.getMessage());
        }
    }

    public static synchronized void init() throws SQLException {
        if (initialized) return;
        Path path = defaultPath();
        try {
            Files.createDirectories(path.getParent());
        } catch (Exception e) {
            throw new SQLException("无法创建数据库目录: " + path.getParent(), e);
        }
        try (Connection conn = DriverManager.getConnection("jdbc:sqlite:" + path);
             Statement st = conn.createStatement()) {
            st.execute("PRAGMA foreign_keys = ON");
            st.execute("PRAGMA journal_mode = WAL");
            // sqlite-jdbc 的 Statement.execute 一次只执行一条 SQL，需按分号拆分
            for (String sql : SCHEMA.split(";")) {
                if (!sql.isBlank()) st.execute(sql.trim());
            }
            seed(conn);
        }
        initialized = true;
    }

    public static final String SCHEMA = """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL,
              role TEXT NOT NULL CHECK(role IN ('班长','生活委员','学习委员','普通学生'))
            );
            CREATE TABLE IF NOT EXISTS affairs (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              title TEXT NOT NULL,
              description TEXT NOT NULL DEFAULT '',
              type TEXT NOT NULL CHECK(type IN ('通知','请假','活动报名','值日安排')),
              publisher_id INTEGER NOT NULL REFERENCES users(id),
              status TEXT NOT NULL DEFAULT '待处理' CHECK(status IN ('待处理','进行中','已完成')),
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS affair_comments (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              affair_id INTEGER NOT NULL REFERENCES affairs(id) ON DELETE CASCADE,
              user_id INTEGER NOT NULL REFERENCES users(id),
              content TEXT NOT NULL,
              created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_affairs_status_created ON affairs(status, created_at);
            CREATE INDEX IF NOT EXISTS idx_affairs_publisher ON affairs(publisher_id);
            CREATE INDEX IF NOT EXISTS idx_comments_affair ON affair_comments(affair_id);
            """;

    private static void bind(PreparedStatement ps, Object... args) throws SQLException {
        for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
    }

    private static void seed(Connection conn) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("SELECT COUNT(*) AS n FROM users");
             ResultSet rs = ps.executeQuery()) {
            rs.next();
            if (rs.getInt("n") > 0) return;
        }
        String t = now();
        conn.setAutoCommit(false);
        try (PreparedStatement u = conn.prepareStatement("INSERT INTO users (username, name, role) VALUES (?,?,?)");
             PreparedStatement a = conn.prepareStatement("""
                 INSERT INTO affairs (title, description, type, publisher_id, status, created_at, updated_at)
                 VALUES (?,?,?,?,?,?,?)
                 """)) {
            bind(u, "monitor", "陈雨欣", "班长"); u.addBatch();
            bind(u, "life", "李生活", "生活委员"); u.addBatch();
            bind(u, "study", "王学习", "学习委员"); u.addBatch();
            bind(u, "student", "赵同学", "普通学生"); u.addBatch();
            u.executeBatch();

            bind(a, "秋季运动会报名", "请各班同学于周五前完成线上报名，包含接力与趣味项目。", "活动报名", 1, "进行中", t, t); a.addBatch();
            bind(a, "周三教室值日安排", "第三小组负责扫地、擦黑板与关窗，放学后完成。", "值日安排", 2, "待处理", t, t); a.addBatch();
            bind(a, "班费收缴通知", "本学期班费每人 50 元，由生活委员统一登记公示。", "通知", 2, "已完成", t, t); a.addBatch();
            bind(a, "请假：周四下午体测", "因医院复查申请周四下午请假，已附请假条。", "请假", 4, "待处理", t, t); a.addBatch();
            bind(a, "图书馆自习室预约", "期末考试周集体预约二楼研讨室，名额 20 人。", "通知", 3, "进行中", t, t); a.addBatch();
            a.executeBatch();
            conn.commit();
        } catch (SQLException e) {
            conn.rollback();
            throw e;
        } finally {
            conn.setAutoCommit(true);
        }
    }
}
