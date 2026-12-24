# -*- coding: utf-8 -*-
"""RBAC 就地升级脚本（无破坏性，可重复执行）：
为现有库补充数据归属字段 farmers.user_id / intentions.user_id，并绑定 farmer1/buyer1 演示账号。
注意：完整重置演示数据请用 init_db.py（会重建全部数据）；本脚本用于保留现有数据就地升级。
"""
from app import create_app
from models import db, User, Farmer, Intention

app = create_app()

DDL = [
    ('farmers', 'user_id', 'ALTER TABLE farmers ADD COLUMN user_id INTEGER REFERENCES users(id)'),
    ('intentions', 'user_id', 'ALTER TABLE intentions ADD COLUMN user_id INTEGER REFERENCES users(id)'),
]


def column_exists(table, col):
    rows = db.session.execute(db.text('PRAGMA table_info(%s)' % table)).fetchall()
    return any(r[1] == col for r in rows)


with app.app_context():
    for table, col, ddl in DDL:
        if not column_exists(table, col):
            db.session.execute(db.text(ddl))
            print('已添加字段: %s.%s' % (table, col))
        else:
            print('字段已存在: %s.%s' % (table, col))
    db.session.commit()
    # 农户账号 ↔ 农户档案
    u = User.query.filter_by(username='farmer1').first()
    f = Farmer.query.filter_by(name='张建国').first()
    if u and f and not f.user_id:
        f.user_id = u.id
        print('已绑定 farmer1 → 农户档案「张建国」')
    # 采购商账号 ↔ 其名下采购意向
    u = User.query.filter_by(username='buyer1').first()
    if u:
        for key in ('宏发果业', '社区团购'):
            for it in Intention.query.filter(Intention.company.like('%' + key + '%'),
                                             Intention.user_id.is_(None)).all():
                it.user_id = u.id
                print('已绑定 buyer1 → 采购意向「%s」' % it.company)
    db.session.commit()
    print('升级完成')
