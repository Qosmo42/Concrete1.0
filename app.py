# -*- coding: utf-8 -*-
"""乡村特色农产品产销信息管理系统 —— Flask 应用入口"""
import os
import pathlib

from flask import Flask, render_template

from models import db
import routes_api
import routes_ai

BASEDIR = pathlib.Path(__file__).resolve().parent


def create_app():
    app = Flask(__name__)
    # 开源默认随机生成，避免把固定密钥写进代码；生产环境请通过环境变量 SECRET_KEY 固定设置
    app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY') or os.urandom(32).hex()
    app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///' + (BASEDIR / 'agri.db').as_posix()
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0  # 演示系统：静态资源不缓存，避免改版后浏览器用旧文件
    app.json.ensure_ascii = False
    db.init_app(app)
    app.register_blueprint(routes_api.api)
    app.register_blueprint(routes_ai.ai_bp)

    @app.route('/')
    def index():
        return render_template('index.html')

    @app.route('/login')
    def login_page():
        return render_template('login.html')

    return app


app = create_app()

if __name__ == '__main__':
    print('=' * 56)
    print('  乡村特色农产品产销信息管理系统 启动中...')
    print('  访问地址: http://127.0.0.1:5000')
    print('  默认账号: admin / admin123')
    print('=' * 56)
    app.run(host='127.0.0.1', port=5000, debug=False, threaded=True)
