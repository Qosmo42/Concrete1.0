@echo off
chcp 65001 >nul
title 乡村特色农产品产销信息管理系统
cd /d %~dp0
if not exist .venv (
  echo 首次运行，正在创建运行环境，请耐心等待...
  python -m venv .venv
  .venv\Scripts\python -m pip install -q -r requirements.txt
)
if not exist agri.db (
  echo 正在初始化数据库...
  .venv\Scripts\python init_db.py
)
echo 系统启动中，浏览器将自动打开 http://127.0.0.1:5000
echo 默认账号: admin / admin123   关闭本窗口即停止系统
start "" http://127.0.0.1:5000
.venv\Scripts\python app.py
pause
