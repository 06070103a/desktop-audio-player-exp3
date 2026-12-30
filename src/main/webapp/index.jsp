<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<html>
<head>
    <title>班级管理系统 - 登录</title>
    <style>
        body { font-family: sans-serif; background: #2b2b2b; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; color: white; }
        .box { background: #3c3f41; padding: 40px; border-radius: 8px; width: 300px; text-align: center; }
        input { width: 90%; padding: 10px; margin: 10px 0; border: none; border-radius: 4px; }
        button { width: 100%; padding: 10px; background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 16px; }
        button:hover { background: #0056b3; }
    </style>
</head>
<body>
<div class="box">
    <h2>班级管理系统</h2>
    <p style="color: #ff4d4d; font-size: 14px;">${error}</p>
    <form action="login" method="post">
        <input type="text" name="username" placeholder="请输入账号" required><br>
        <input type="password" name="password" placeholder="请输入密码" required><br>
        <button type="submit">登 录</button>
    </form>
</div>
</body>
</html>