# -*- coding: utf-8 -*-
"""接口层：认证 + 注册 + RBAC 鉴权 + 业务模块 CRUD + 统计 + 数据导出 + 操作日志 + 个人中心"""
import csv
import io
import re
from datetime import datetime, date, timedelta
from functools import wraps
from urllib.parse import quote

from flask import Blueprint, request, session, jsonify, Response

from models import (db, User, Farmer, Category, Origin, Supply, Intention,
                    Order, Inventory, Announcement, OpLog)

api = Blueprint('api', __name__)


def ok(data=None, msg='ok'):
    return jsonify({'code': 0, 'msg': msg, 'data': data})


def err(msg, code=1):
    return jsonify({'code': code, 'msg': msg, 'data': None})


def login_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if not session.get('uid'):
            return err('未登录或登录已过期', 401)
        return fn(*a, **kw)
    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*a, **kw):
        if not session.get('uid'):
            return err('未登录或登录已过期', 401)
        if session.get('role') != 'admin':
            return err('需要管理员权限', 403)
        return fn(*a, **kw)
    return wrapper


def roles_required(*roles):
    """多角色准入：不在名单内的角色一律 403（后端强制，不信任前端）"""
    def deco(fn):
        @wraps(fn)
        def wrapper(*a, **kw):
            if not session.get('uid'):
                return err('未登录或登录已过期', 401)
            if session.get('role') not in roles:
                return err('没有操作权限', 403)
            return fn(*a, **kw)
        return wrapper
    return deco


def parse_date(s):
    try:
        return datetime.strptime(s, '%Y-%m-%d').date() if s else None
    except Exception:
        return None


def log_op(module, action, detail=''):
    """记录操作日志（尽力而为，失败不影响主流程）"""
    try:
        db.session.add(OpLog(username=session.get('uname') or '-',
                             role=session.get('role') or '-',
                             module=module, action=action,
                             detail=(str(detail) or '')[:500],
                             ip=request.remote_addr or ''))
        db.session.commit()
    except Exception:
        db.session.rollback()


def current_farmer():
    """当前登录账号关联的农户档案（农户数据归属依据；无则 None）"""
    if not session.get('uid'):
        return None
    return Farmer.query.filter_by(user_id=session.get('uid')).first()


def check_supply_own(sid):
    """校验当前用户能否操作指定货源：admin 任意；farmer 仅本人档案的货源。
    返回 (supply, 错误响应)；通过时错误响应为 None"""
    s = db.session.get(Supply, sid) if sid else None
    if not s:
        return None, err('货源不存在')
    role = session.get('role')
    if role == 'admin':
        return s, None
    if role == 'farmer':
        f = current_farmer()
        if f and s.farmer_id == f.id:
            return s, None
        return None, err('只能操作自己登记的货源', 403)
    return None, err('没有操作权限', 403)


def check_intention_own(iid):
    """校验当前用户能否操作指定采购意向：admin 任意；buyer 仅本人发布的。
    返回 (intention, 错误响应)"""
    it = db.session.get(Intention, iid) if iid else None
    if not it:
        return None, err('记录不存在')
    role = session.get('role')
    if role == 'admin':
        return it, None
    if role == 'buyer' and it.user_id == session.get('uid'):
        return it, None
    return None, err('只能操作自己发布的采购意向', 403)


def fill(obj, fields, d):
    """按白名单把前端提交的字段写入模型对象（数字自动转型）"""
    for f in fields:
        if f not in d:
            continue
        v = d[f]
        cur = getattr(obj, f, None)
        if isinstance(cur, float):
            try:
                v = float(v or 0)
            except Exception:
                v = 0.0
        elif isinstance(cur, int) and not isinstance(cur, bool):
            try:
                v = int(float(v or 0))
            except Exception:
                v = 0
        setattr(obj, f, v)
    return obj


def page_data(query):
    page = request.args.get('page', 1, type=int)
    size = request.args.get('size', 10, type=int)
    pg = query.paginate(page=page, per_page=size, error_out=False)
    return {'list': [x.to_dict() for x in pg.items], 'total': pg.total,
            'page': page, 'size': size}


def csv_response(filename, header, rows):
    """生成带 UTF-8 BOM 的 CSV（Excel 双击打开不乱码）"""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    resp = Response('﻿' + buf.getvalue(), mimetype='text/csv; charset=utf-8')
    resp.headers['Content-Disposition'] = "attachment; filename*=UTF-8''" + quote(filename)
    return resp


# ---------------- 认证 ----------------
@api.route('/api/login', methods=['POST'])
def login():
    d = request.get_json(silent=True) or {}
    u = User.query.filter_by(username=(d.get('username') or '').strip()).first()
    if not u or not u.check_password(d.get('password') or ''):
        return err('用户名或密码错误')
    session['uid'] = u.id
    session['role'] = u.role
    session['uname'] = u.real_name or u.username
    log_op('系统', '登录', '用户 %s 登录成功' % u.username)
    return ok(u.to_dict(), '登录成功')


@api.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return ok(None, '已退出登录')


USERNAME_RE = re.compile(r'^[A-Za-z0-9_一-龥]{3,20}$')


@api.route('/api/register', methods=['POST'])
def register():
    """注册仅开放农户/采购商；管理员账号由系统内置，不开放注册"""
    d = request.get_json(silent=True) or {}
    username = (d.get('username') or '').strip()
    password = d.get('password') or ''
    role = d.get('role')
    real_name = (d.get('real_name') or '').strip()[:50]
    phone = (d.get('phone') or '').strip()[:20]
    if role not in ('farmer', 'buyer'):
        return err('注册仅开放「农户 / 采购商」账号')
    if not USERNAME_RE.match(username):
        return err('登录名需 3-20 位字母、数字、下划线或中文')
    if len(password) < 6:
        return err('密码长度至少 6 位')
    if User.query.filter_by(username=username).count():
        return err('登录名已被占用')
    u = User(username=username, role=role,
             real_name=real_name or None, phone=phone or None)
    u.set_password(password)
    db.session.add(u)
    db.session.flush()  # 先取到 u.id，农户注册需同步建档建立归属
    if role == 'farmer':
        db.session.add(Farmer(name=real_name or username, phone=phone or None,
                              user_id=u.id, status='正常'))
    db.session.commit()
    try:
        db.session.add(OpLog(username=username, role=role, module='系统', action='注册',
                             detail='新用户注册（%s）' % ('农户' if role == 'farmer' else '采购商'),
                             ip=request.remote_addr or ''))
        db.session.commit()
    except Exception:
        db.session.rollback()
    return ok(None, '注册成功，请使用新账号登录')


@api.route('/api/me')
@login_required
def me():
    u = db.session.get(User, session.get('uid'))
    return ok(u.to_dict() if u else None)


# ---------------- 个人中心 ----------------
@api.route('/api/profile', methods=['POST'])
@login_required
def profile_save():
    d = request.get_json(silent=True) or {}
    u = db.session.get(User, session.get('uid'))
    if not u:
        return err('用户不存在')
    if 'real_name' in d:
        u.real_name = (str(d['real_name'] or '').strip())[:50]
    if 'phone' in d:
        u.phone = (str(d['phone'] or '').strip())[:20]
    session['uname'] = u.real_name or u.username
    db.session.commit()
    log_op('个人中心', '修改', '更新个人资料')
    return ok(u.to_dict(), '资料已更新')


@api.route('/api/profile/password', methods=['POST'])
@login_required
def profile_password():
    d = request.get_json(silent=True) or {}
    u = db.session.get(User, session.get('uid'))
    if not u or not u.check_password(d.get('old') or ''):
        return err('原密码不正确')
    new = (d.get('new') or '').strip()
    if len(new) < 6:
        return err('新密码长度至少 6 位')
    u.set_password(new)
    db.session.commit()
    log_op('个人中心', '修改', '修改登录密码')
    return ok(None, '密码修改成功，下次登录请使用新密码')


# ---------------- 农户档案 ----------------
FARMER_FIELDS = ['name', 'gender', 'age', 'phone', 'id_card', 'village', 'county',
                 'main_crop', 'plant_area', 'bank_account', 'status', 'remark']


def _farmer_filtered(q):
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(Farmer.name.like(like), Farmer.village.like(like),
                            Farmer.county.like(like), Farmer.main_crop.like(like)))
    if request.args.get('status'):
        q = q.filter_by(status=request.args['status'])
    return q


@api.route('/api/farmers')
@login_required
def farmer_list():
    pg = page_data(_farmer_filtered(Farmer.query).order_by(Farmer.id.desc()))
    if session.get('role') != 'admin':  # 身份证号/一卡通号仅管理员可见
        for r in pg['list']:
            if r['idCard']:
                r['idCard'] = r['idCard'][:4] + '***********' + r['idCard'][-4:]
            if r['bankAccount']:
                r['bankAccount'] = '****' + r['bankAccount'][-4:]
    return ok(pg)


@api.route('/api/farmers/export')
@admin_required
def farmer_export():
    rows = [[f.id, f.name, f.gender, f.age, f.phone or '', f.id_card or '',
             f.village or '', f.county or '', f.main_crop or '', f.plant_area or 0,
             f.bank_account or '', f.status, f.remark or '',
             f.created_at.strftime('%Y-%m-%d %H:%M') if f.created_at else '']
            for f in _farmer_filtered(Farmer.query).order_by(Farmer.id.desc())]
    log_op('数据导出', '导出', '导出农户档案 %d 条' % len(rows))
    return csv_response('农户档案.csv',
                        ['ID', '姓名', '性别', '年龄', '联系电话', '身份证号', '所在村组',
                         '县区/乡镇', '主营农产品', '种植面积(亩)', '一卡通号', '状态', '备注', '创建时间'],
                        rows)


@api.route('/api/farmers/<int:fid>', methods=['POST'])
@admin_required
def farmer_save(fid):
    d = request.get_json(silent=True) or {}
    f = db.session.get(Farmer, fid) if fid else Farmer()
    fill(f, FARMER_FIELDS, d)
    db.session.add(f)
    db.session.commit()
    log_op('农户档案', '新增' if not fid else '修改', '农户「%s」' % f.name)
    return ok(f.to_dict(), '保存成功')


@api.route('/api/farmers/<int:fid>/delete', methods=['POST'])
@admin_required
def farmer_delete(fid):
    f = db.session.get(Farmer, fid)
    if not f:
        return err('记录不存在')
    if Supply.query.filter_by(farmer_id=fid).count():
        return err('该农户名下存在货源记录，无法删除（可先将农户状态改为「停用」）')
    db.session.delete(f)
    db.session.commit()
    log_op('农户档案', '删除', '农户「%s」' % f.name)
    return ok(None, '删除成功')


# ---------------- 农产品品类 ----------------
CATEGORY_FIELDS = ['name', 'unit', 'ref_price_low', 'ref_price_high',
                   'storage', 'description']


@api.route('/api/categories')
@login_required
def category_list():
    q = Category.query
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        q = q.filter(Category.name.like('%' + kw + '%'))
    return ok(page_data(q.order_by(Category.id)))


@api.route('/api/categories/all')
@login_required
def category_all():
    return ok([c.to_dict() for c in Category.query.order_by(Category.id)])


@api.route('/api/categories/export')
@admin_required
def category_export():
    rows = [[c.id, c.name, c.unit, c.ref_price_low, c.ref_price_high,
             c.storage or '', c.description or '',
             c.created_at.strftime('%Y-%m-%d %H:%M') if c.created_at else '']
            for c in Category.query.order_by(Category.id)]
    log_op('数据导出', '导出', '导出农产品品类 %d 条' % len(rows))
    return csv_response('农产品品类.csv',
                        ['ID', '品类名称', '计量单位', '参考价下限(元)', '参考价上限(元)',
                         '储存方式', '品类介绍', '创建时间'], rows)


@api.route('/api/categories/<int:cid>', methods=['POST'])
@admin_required
def category_save(cid):
    d = request.get_json(silent=True) or {}
    c = db.session.get(Category, cid) if cid else Category()
    fill(c, CATEGORY_FIELDS, d)
    db.session.add(c)
    db.session.commit()
    log_op('农产品品类', '新增' if not cid else '修改', '品类「%s」' % c.name)
    return ok(c.to_dict(), '保存成功')


@api.route('/api/categories/<int:cid>/delete', methods=['POST'])
@admin_required
def category_delete(cid):
    c = db.session.get(Category, cid)
    if not c:
        return err('记录不存在')
    used = Supply.query.filter_by(category_id=cid).count() + \
        Intention.query.filter_by(category_id=cid).count() + \
        Inventory.query.filter_by(category_id=cid).count()
    if used:
        return err('该品类已被货源/采购意向/库存引用，无法删除')
    db.session.delete(c)
    db.session.commit()
    log_op('农产品品类', '删除', '品类「%s」' % c.name)
    return ok(None, '删除成功')


# ---------------- 产地信息 ----------------
ORIGIN_FIELDS = ['name', 'region', 'area', 'features', 'cert', 'contact']


@api.route('/api/origins')
@login_required
def origin_list():
    q = Origin.query
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(Origin.name.like(like), Origin.region.like(like)))
    return ok(page_data(q.order_by(Origin.id.desc())))


@api.route('/api/origins/all')
@login_required
def origin_all():
    return ok([o.to_dict() for o in Origin.query.order_by(Origin.id)])


@api.route('/api/origins/export')
@admin_required
def origin_export():
    rows = [[o.id, o.name, o.region or '', o.area or 0, o.features or '',
             o.cert or '无', o.contact or '',
             o.created_at.strftime('%Y-%m-%d %H:%M') if o.created_at else '']
            for o in Origin.query.order_by(Origin.id)]
    log_op('数据导出', '导出', '导出产地信息 %d 条' % len(rows))
    return csv_response('产地信息.csv',
                        ['ID', '产地/基地名称', '所属区域', '基地面积(亩)', '气候土壤特点',
                         '认证情况', '负责人及电话', '创建时间'], rows)


@api.route('/api/origins/<int:oid>', methods=['POST'])
@admin_required
def origin_save(oid):
    d = request.get_json(silent=True) or {}
    o = db.session.get(Origin, oid) if oid else Origin()
    fill(o, ORIGIN_FIELDS, d)
    db.session.add(o)
    db.session.commit()
    log_op('产地信息', '新增' if not oid else '修改', '产地「%s」' % o.name)
    return ok(o.to_dict(), '保存成功')


@api.route('/api/origins/<int:oid>/delete', methods=['POST'])
@admin_required
def origin_delete(oid):
    o = db.session.get(Origin, oid)
    if not o:
        return err('记录不存在')
    if Supply.query.filter_by(origin_id=oid).count():
        return err('该产地已被货源引用，无法删除')
    db.session.delete(o)
    db.session.commit()
    log_op('产地信息', '删除', '产地「%s」' % o.name)
    return ok(None, '删除成功')


# ---------------- 供货登记 ----------------
SUPPLY_FIELDS = ['farmer_id', 'category_id', 'origin_id', 'product_name', 'quantity',
                 'unit', 'price', 'quality_grade', 'status', 'description']


def _supply_filtered(q):
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        q = q.filter(Supply.product_name.like('%' + kw + '%'))
    if request.args.get('status'):
        q = q.filter_by(status=request.args['status'])
    if request.args.get('categoryId'):
        q = q.filter_by(category_id=request.args['categoryId'])
    return q


def _supply_scoped(q):
    """按角色过滤货源：admin 全部；farmer 仅本人档案的；buyer 仅在售的"""
    role = session.get('role')
    if role == 'farmer':
        f = current_farmer()
        q = q.filter(Supply.farmer_id == (f.id if f else -1))
    elif role == 'buyer':
        q = q.filter_by(status='在售')
    return q


@api.route('/api/supplies')
@login_required
def supply_list():
    return ok(page_data(_supply_filtered(_supply_scoped(Supply.query)).order_by(Supply.id.desc())))


@api.route('/api/supplies/all')
@login_required
def supply_all():
    q = _supply_scoped(Supply.query)
    if request.args.get('status'):
        q = q.filter_by(status=request.args['status'])
    return ok([s.to_dict() for s in q.order_by(Supply.id.desc())])


@api.route('/api/supplies/export')
@admin_required
def supply_export():
    rows = [[s.id, s.product_name, s.farmer.name if s.farmer else '',
             s.category.name if s.category else '', s.origin.name if s.origin else '',
             s.quantity, s.unit, s.price, s.quality_grade,
             s.harvest_date.strftime('%Y-%m-%d') if s.harvest_date else '',
             s.status, s.description or '',
             s.created_at.strftime('%Y-%m-%d %H:%M') if s.created_at else '']
            for s in _supply_filtered(Supply.query).order_by(Supply.id.desc())]
    log_op('数据导出', '导出', '导出供货登记 %d 条' % len(rows))
    return csv_response('供货登记.csv',
                        ['ID', '产品名称', '所属农户', '品类', '产地', '供货数量', '单位',
                         '报价(元/单位)', '品质等级', '采收日期', '状态', '产品描述', '登记时间'],
                        rows)


@api.route('/api/supplies/<int:sid>', methods=['POST'])
@login_required
def supply_save(sid):
    d = request.get_json(silent=True) or {}
    role = session.get('role')
    if role not in ('admin', 'farmer'):
        return err('采购商无权登记货源', 403)
    s = db.session.get(Supply, sid) if sid else Supply()
    if sid and not s:
        return err('货源不存在')
    if role == 'farmer':
        f = current_farmer()
        if not f:
            return err('当前账号未关联农户档案，请联系管理员')
        if sid and s.farmer_id != f.id:
            return err('只能修改自己登记的货源', 403)
    old_status = s.status if sid else None
    fill(s, SUPPLY_FIELDS, d)
    hd = parse_date(d.get('harvestDate') or d.get('harvest_date'))
    if hd:
        s.harvest_date = hd
    if role == 'farmer':
        # 农户：归属强制本人；状态字段不可自改（新建一律「待审核」，上架需管理员审核）
        s.farmer_id = f.id
        s.status = old_status if sid else '待审核'
    if not (s.farmer_id and s.category_id and s.product_name):
        return err('农户、品类、产品名称为必填项')
    db.session.add(s)
    db.session.commit()
    log_op('供货登记', '新增' if not sid else '修改', '货源「%s」' % s.product_name)
    return ok(s.to_dict(), '保存成功')


@api.route('/api/supplies/<int:sid>/audit', methods=['POST'])
@admin_required
def supply_audit(sid):
    s = db.session.get(Supply, sid)
    if not s:
        return err('货源不存在')
    st = (request.get_json(silent=True) or {}).get('status')
    if st not in ('待审核', '在售', '已下架'):
        return err('非法状态')
    s.status = st
    if st == '在售':
        inv = Inventory.query.filter_by(supply_id=s.id).first()
        if not inv:
            db.session.add(Inventory(supply_id=s.id, category_id=s.category_id,
                                     current_qty=s.quantity,
                                     warn_qty=max(50, round((s.quantity or 0) * 0.1))))
    db.session.commit()
    log_op('供货登记', '审核', '货源「%s」状态 → %s' % (s.product_name, st))
    return ok(s.to_dict(), '审核状态已更新')


@api.route('/api/supplies/<int:sid>/delete', methods=['POST'])
@admin_required
def supply_delete(sid):
    s = db.session.get(Supply, sid)
    if not s:
        return err('货源不存在')
    if Order.query.filter_by(supply_id=sid).count():
        return err('该货源已产生订单，不能删除（可下架）')
    Inventory.query.filter_by(supply_id=sid).delete()
    db.session.delete(s)
    db.session.commit()
    log_op('供货登记', '删除', '货源「%s」' % s.product_name)
    return ok(None, '删除成功')


# ---------------- 采购意向 ----------------
INTENTION_FIELDS = ['buyer_name', 'company', 'category_id', 'keyword', 'quantity',
                    'expected_price', 'contact', 'status', 'remark']


def _intention_filtered(q):
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(Intention.buyer_name.like(like),
                            Intention.company.like(like),
                            Intention.keyword.like(like)))
    if request.args.get('status'):
        q = q.filter_by(status=request.args['status'])
    return q


@api.route('/api/intentions')
@login_required
def intention_list():
    q = Intention.query
    role = session.get('role')
    if role == 'buyer':  # 采购商仅见自己发布的意向
        q = q.filter(Intention.user_id == session.get('uid'))
    elif role == 'farmer':  # 农户可见「求购中」行情
        q = q.filter_by(status='求购中')
    return ok(page_data(_intention_filtered(q).order_by(Intention.id.desc())))


@api.route('/api/intentions/export')
@admin_required
def intention_export():
    rows = [[i.id, i.buyer_name, i.company or '', i.category.name if i.category else '',
             i.keyword or '', i.quantity, i.expected_price or '',
             i.deadline.strftime('%Y-%m-%d') if i.deadline else '',
             i.contact or '', i.status, i.remark or '',
             i.created_at.strftime('%Y-%m-%d %H:%M') if i.created_at else '']
            for i in _intention_filtered(Intention.query).order_by(Intention.id.desc())]
    log_op('数据导出', '导出', '导出采购意向 %d 条' % len(rows))
    return csv_response('采购意向.csv',
                        ['ID', '采购商', '采购单位', '意向品类', '关键词', '需求数量',
                         '期望单价(元)', '采购截止', '联系方式', '状态', '其他要求', '发布时间'],
                        rows)


@api.route('/api/intentions/<int:iid>', methods=['POST'])
@login_required
def intention_save(iid):
    d = request.get_json(silent=True) or {}
    role = session.get('role')
    if role not in ('admin', 'buyer'):
        return err('农户无权发布采购意向', 403)
    it = db.session.get(Intention, iid) if iid else Intention()
    old_status = it.status if iid else None
    if role == 'buyer':
        if iid and it.user_id != session.get('uid'):
            return err('只能修改自己发布的采购意向', 403)
    fill(it, INTENTION_FIELDS, d)
    dl = parse_date(d.get('deadline'))
    if dl:
        it.deadline = dl
    if role == 'buyer':
        # 采购商：身份强制本人；状态不可自改（成交/关闭由管理员或订单联动维护）
        it.user_id = session.get('uid')
        u = db.session.get(User, session.get('uid'))
        it.buyer_name = u.real_name or u.username
        it.status = old_status if iid else '求购中'
    if not it.buyer_name:
        return err('采购商/联系人为必填项')
    db.session.add(it)
    db.session.commit()
    log_op('采购意向', '新增' if not iid else '修改', '意向「%s」' % (it.company or it.buyer_name))
    return ok(it.to_dict(), '保存成功')


@api.route('/api/intentions/<int:iid>/delete', methods=['POST'])
@login_required
def intention_delete(iid):
    it, e = check_intention_own(iid)
    if e:
        return e
    if Order.query.filter_by(intention_id=iid).count():
        return err('该采购意向已关联订单，无法删除（可将状态改为「已关闭」）')
    db.session.delete(it)
    db.session.commit()
    log_op('采购意向', '删除', '意向「%s」' % (it.company or it.buyer_name))
    return ok(None, '删除成功')


# ---------------- 订单记录 ----------------
ORDER_FIELDS = ['buyer_name', 'product_name', 'quantity', 'unit', 'unit_price',
                'status', 'remark']


def _order_filtered(q):
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(Order.order_no.like(like), Order.buyer_name.like(like),
                            Order.product_name.like(like)))
    if request.args.get('status'):
        q = q.filter_by(status=request.args['status'])
    return q


@api.route('/api/orders')
@login_required
def order_list():
    q = Order.query
    role = session.get('role')
    if role == 'farmer':  # 农户：本农户货源产生的订单
        f = current_farmer()
        q = q.join(Supply, Order.supply_id == Supply.id).filter(Supply.farmer_id == (f.id if f else -1))
    elif role == 'buyer':  # 采购商：本人意向关联的订单
        ids = [r[0] for r in db.session.query(Intention.id).filter_by(user_id=session.get('uid')).all()]
        q = q.filter(Order.intention_id.in_(ids or [-1]))
    return ok(page_data(_order_filtered(q).order_by(Order.id.desc())))


@api.route('/api/orders/export')
@admin_required
def order_export():
    rows = [[o.order_no, o.product_name or '', o.buyer_name, o.quantity, o.unit,
             o.unit_price, o.total_amount,
             o.order_date.strftime('%Y-%m-%d') if o.order_date else '',
             o.status, o.remark or '']
            for o in _order_filtered(Order.query).order_by(Order.id.desc())]
    log_op('数据导出', '导出', '导出订单记录 %d 条' % len(rows))
    return csv_response('订单记录.csv',
                        ['订单编号', '产品名称', '采购方', '成交数量', '单位', '成交单价(元)',
                         '总金额(元)', '下单日期', '状态', '备注'],
                        rows)


@api.route('/api/orders/<int:oid>', methods=['POST'])
@admin_required
def order_save(oid):
    d = request.get_json(silent=True) or {}
    if oid:
        o = db.session.get(Order, oid)
        if not o:
            return err('订单不存在')
    else:
        o = Order()
        o.order_no = 'SO' + datetime.now().strftime('%Y%m%d%H%M%S') + '%03d' % (Order.query.count() % 1000 + 1)
    fill(o, ORDER_FIELDS, d)
    o.supply_id = d.get('supplyId') or d.get('supply_id') or o.supply_id
    o.intention_id = d.get('intentionId') or d.get('intention_id') or o.intention_id
    o.order_date = parse_date(d.get('orderDate') or d.get('order_date')) or (o.order_date or date.today())
    if o.supply_id:
        sp = db.session.get(Supply, o.supply_id)
        if sp:
            o.product_name = o.product_name or sp.product_name
            o.unit = o.unit or sp.unit
    o.quantity = float(o.quantity or 0)
    o.unit_price = float(o.unit_price or 0)
    o.total_amount = round(o.quantity * o.unit_price, 2)
    if not (o.buyer_name or '').strip():
        return err('采购方为必填项')
    if o.quantity <= 0:
        return err('成交数量必须大于 0')
    db.session.add(o)
    db.session.commit()
    log_op('订单记录', '新增' if not oid else '修改',
           '订单 %s（%s ×%s，¥%s）' % (o.order_no, o.product_name, o.quantity, o.total_amount))
    return ok(o.to_dict(), '订单保存成功')


@api.route('/api/orders/<int:oid>/status', methods=['POST'])
@admin_required
def order_status(oid):
    o = db.session.get(Order, oid)
    if not o:
        return err('订单不存在')
    st = (request.get_json(silent=True) or {}).get('status')
    if st not in ('待确认', '已发货', '已完成', '已取消'):
        return err('非法状态')
    old = o.status
    # 状态机：待确认→已发货 扣库存；已发货→待确认/已取消 回补库存
    if st == '已发货' and old == '待确认' and o.supply_id:
        inv = Inventory.query.filter_by(supply_id=o.supply_id).first()
        if inv and (inv.current_qty or 0) < float(o.quantity or 0):
            return err('库存不足：当前库存 %s %s，本次发货需 %s，请先入库补货'
                       % (inv.current_qty, o.unit, o.quantity))
        if inv:
            inv.current_qty = round((inv.current_qty or 0) - float(o.quantity or 0), 2)
    if old == '已发货' and st in ('待确认', '已取消') and o.supply_id:
        inv = Inventory.query.filter_by(supply_id=o.supply_id).first()
        if inv:
            inv.current_qty = round((inv.current_qty or 0) + float(o.quantity or 0), 2)
    o.status = st
    if st == '已完成' and o.intention_id:
        it = db.session.get(Intention, o.intention_id)
        if it:
            it.status = '已成交'
    db.session.commit()
    tip = ''
    if st == '已发货':
        tip = '，已自动扣减库存'
    elif old == '已发货' and st in ('待确认', '已取消'):
        tip = '，已自动回补库存'
    log_op('订单记录', '状态', '订单 %s：%s → %s' % (o.order_no, old, st))
    return ok(o.to_dict(), '订单状态已更新为「%s」%s' % (st, tip))


@api.route('/api/orders/<int:oid>/delete', methods=['POST'])
@admin_required
def order_delete(oid):
    o = db.session.get(Order, oid)
    if not o:
        return err('订单不存在')
    db.session.delete(o)
    db.session.commit()
    log_op('订单记录', '删除', '订单 %s' % o.order_no)
    return ok(None, '删除成功')


# ---------------- 库存管理 ----------------
def _inventory_filtered(q):
    q = q.join(Supply, Inventory.supply_id == Supply.id)
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        q = q.filter(Supply.product_name.like('%' + kw + '%'))
    if request.args.get('low') == '1':
        q = q.filter(Inventory.current_qty <= Inventory.warn_qty)
    return q


@api.route('/api/inventory')
@admin_required
def inventory_list():
    return ok(page_data(_inventory_filtered(Inventory.query).order_by(Inventory.id.desc())))


@api.route('/api/inventory/export')
@admin_required
def inventory_export():
    rows = [[i.id, i.supply.product_name if i.supply else '',
             i.category.name if i.category else '', i.warehouse or '',
             i.current_qty, i.warn_qty, i.supply.unit if i.supply else '斤',
             i.updated_at.strftime('%Y-%m-%d %H:%M') if i.updated_at else '']
            for i in _inventory_filtered(Inventory.query).order_by(Inventory.id.desc())]
    log_op('数据导出', '导出', '导出库存台账 %d 条' % len(rows))
    return csv_response('库存台账.csv',
                        ['ID', '产品名称', '品类', '仓库位置', '当前库存', '预警阈值', '单位', '更新时间'],
                        rows)


@api.route('/api/inventory/<int:iid>', methods=['POST'])
@admin_required
def inventory_save(iid):
    d = request.get_json(silent=True) or {}
    inv = db.session.get(Inventory, iid)
    if not inv:
        return err('库存台账不存在')
    if d.get('warehouse'):
        inv.warehouse = d['warehouse']
    if d.get('warnQty') is not None or d.get('warn_qty') is not None:
        try:
            inv.warn_qty = float(d.get('warnQty') if d.get('warnQty') is not None else d.get('warn_qty'))
        except Exception:
            pass
    db.session.commit()
    log_op('库存管理', '修改', '台账「%s」参数调整' % (inv.supply.product_name if inv.supply else inv.id))
    return ok(inv.to_dict(), '保存成功')


@api.route('/api/inventory/<int:iid>/adjust', methods=['POST'])
@admin_required
def inventory_adjust(iid):
    inv = db.session.get(Inventory, iid)
    if not inv:
        return err('库存台账不存在')
    d = request.get_json(silent=True) or {}
    try:
        delta = float(d.get('delta') or 0)
    except Exception:
        return err('调整数量必须是数字')
    if delta == 0:
        return err('调整数量不能为 0')
    inv.current_qty = max(0, round((inv.current_qty or 0) + delta, 2))
    db.session.commit()
    tip = '入库' if delta > 0 else '出库'
    log_op('库存管理', '调整', '「%s」%s %s' % (inv.supply.product_name if inv.supply else inv.id,
                                              tip, abs(delta)))
    return ok(inv.to_dict(), '%s成功，当前库存 %s' % (tip, inv.current_qty))


# ---------------- 助农公告 ----------------
ANN_FIELDS = ['title', 'content', 'a_type', 'publisher', 'is_pinned']


@api.route('/api/announcements')
@login_required
def ann_list():
    q = Announcement.query
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        q = q.filter(Announcement.title.like('%' + kw + '%'))
    if request.args.get('aType'):
        q = q.filter_by(a_type=request.args['aType'])
    return ok(page_data(q.order_by(Announcement.is_pinned.desc(), Announcement.id.desc())))


@api.route('/api/announcements/export')
@admin_required
def ann_export():
    rows = [[a.id, a.title, a.a_type, a.publisher or '', '是' if a.is_pinned else '否',
             a.created_at.strftime('%Y-%m-%d %H:%M') if a.created_at else '', a.content]
            for a in Announcement.query.order_by(Announcement.id.desc())]
    log_op('数据导出', '导出', '导出助农公告 %d 条' % len(rows))
    return csv_response('助农公告.csv',
                        ['ID', '标题', '类型', '发布人', '置顶', '发布时间', '正文'],
                        rows)


@api.route('/api/announcements/<int:aid>', methods=['POST'])
@admin_required
def ann_save(aid):
    d = request.get_json(silent=True) or {}
    a = db.session.get(Announcement, aid) if aid else Announcement()
    fill(a, ANN_FIELDS, d)
    if d.get('isPinned') is not None:
        a.is_pinned = bool(d['isPinned'])
    if not a.title or not a.content:
        return err('标题和正文不能为空')
    db.session.add(a)
    db.session.commit()
    log_op('助农公告', '新增' if not aid else '修改', '公告「%s」' % a.title)
    return ok(a.to_dict(), '保存成功')


@api.route('/api/announcements/<int:aid>/delete', methods=['POST'])
@admin_required
def ann_delete(aid):
    a = db.session.get(Announcement, aid)
    if not a:
        return err('公告不存在')
    db.session.delete(a)
    db.session.commit()
    log_op('助农公告', '删除', '公告「%s」' % a.title)
    return ok(None, '删除成功')


# ---------------- 系统用户（仅管理员） ----------------
USER_FIELDS = ['username', 'role', 'real_name', 'phone']


@api.route('/api/users')
@admin_required
def user_list():
    kw = (request.args.get('keyword') or '').strip()
    q = User.query
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(User.username.like(like), User.real_name.like(like)))
    return ok(page_data(q.order_by(User.id)))


@api.route('/api/users/export')
@admin_required
def user_export():
    rows = [[u.id, u.username, u.real_name or '', u.phone or '',
             ({'admin': '管理员', 'farmer': '农户', 'buyer': '采购商'}).get(u.role, u.role),
             u.created_at.strftime('%Y-%m-%d %H:%M') if u.created_at else '']
            for u in User.query.order_by(User.id)]
    log_op('数据导出', '导出', '导出系统用户 %d 条' % len(rows))
    return csv_response('系统用户.csv',
                        ['ID', '登录名', '姓名', '联系电话', '角色', '创建时间'], rows)


@api.route('/api/users/<int:uid>', methods=['POST'])
@admin_required
def user_save(uid):
    d = request.get_json(silent=True) or {}
    if uid:
        u = db.session.get(User, uid)
        if not u:
            return err('用户不存在')
    else:
        if not (d.get('username') and d.get('password')):
            return err('新增用户必须填写登录名和密码')
        if User.query.filter_by(username=d['username']).count():
            return err('登录名已存在')
        u = User(username=d['username'])
    if d.get('password'):
        u.set_password(d['password'])
    if u.role not in ('admin', 'farmer', 'buyer', None):
        return err('非法角色')
    fill(u, USER_FIELDS, d)
    if u.role not in ('admin', 'farmer', 'buyer'):
        u.role = 'buyer'
    if not (u.username or '').strip():
        return err('登录名不能为空')
    if User.query.filter(User.username == u.username, User.id != u.id).count():
        return err('登录名已存在')
    db.session.add(u)
    db.session.commit()
    log_op('系统用户', '新增' if not uid else '修改', '用户「%s」' % u.username)
    return ok(u.to_dict(), '保存成功')


@api.route('/api/users/<int:uid>/delete', methods=['POST'])
@admin_required
def user_delete(uid):
    if uid == session.get('uid'):
        return err('不能删除当前登录账号')
    u = db.session.get(User, uid)
    if not u:
        return err('用户不存在')
    db.session.delete(u)
    db.session.commit()
    log_op('系统用户', '删除', '用户「%s」' % u.username)
    return ok(None, '删除成功')


# ---------------- 操作日志（仅管理员） ----------------
@api.route('/api/oplogs')
@admin_required
def oplog_list():
    q = OpLog.query
    kw = (request.args.get('keyword') or '').strip()
    if kw:
        like = '%' + kw + '%'
        q = q.filter(db.or_(OpLog.username.like(like), OpLog.module.like(like),
                            OpLog.action.like(like), OpLog.detail.like(like)))
    return ok(page_data(q.order_by(OpLog.id.desc())))


@api.route('/api/oplogs/clear', methods=['POST'])
@admin_required
def oplog_clear():
    n = OpLog.query.delete()
    db.session.commit()
    return ok(None, '已清空 %d 条日志' % n)


# ---------------- 统计分析 ----------------
def build_overview():
    role = session.get('role')
    uid = session.get('uid')
    if role == 'farmer':  # 农户视角：本人货源与关联订单
        f = current_farmer()
        fid = f.id if f else -1
        own = Supply.query.filter_by(farmer_id=fid)
        own_orders = Order.query.join(Supply, Order.supply_id == Supply.id).filter(
            Supply.farmer_id == fid, Order.status != '已取消')
        amt = own_orders.with_entities(db.func.coalesce(db.func.sum(Order.total_amount), 0)).scalar()
        return {'role': 'farmer',
                'supplyCount': own.count(),
                'supplyOnSale': own.filter_by(status='在售').count(),
                'supplyPending': own.filter_by(status='待审核').count(),
                'orderCount': own_orders.count(),
                'orderAmount': round(float(amt or 0), 2),
                'intentionOpen': Intention.query.filter_by(status='求购中').count()}
    if role == 'buyer':  # 采购商视角：本人意向与关联订单
        ids = [r[0] for r in db.session.query(Intention.id).filter_by(user_id=uid).all()]
        own_orders = Order.query.filter(Order.intention_id.in_(ids or [-1]),
                                        Order.status != '已取消')
        amt = own_orders.with_entities(db.func.coalesce(db.func.sum(Order.total_amount), 0)).scalar()
        return {'role': 'buyer',
                'intentionCount': len(ids),
                'intentionOpen': Intention.query.filter(Intention.id.in_(ids or [-1]),
                                                        Intention.status == '求购中').count(),
                'supplyOnSale': Supply.query.filter_by(status='在售').count(),
                'orderCount': own_orders.count(),
                'orderAmount': round(float(amt or 0), 2)}
    low_stock = Inventory.query.filter(Inventory.current_qty <= Inventory.warn_qty).count()
    amount = db.session.query(db.func.coalesce(db.func.sum(Order.total_amount), 0)).filter(
        Order.status != '已取消').scalar() or 0
    # 本月成交额与环比
    now = date.today()
    m_start = now.replace(day=1)
    prev_end = m_start - timedelta(days=1)
    prev_start = prev_end.replace(day=1)

    def _range_sum(a, b):
        v = db.session.query(db.func.coalesce(db.func.sum(Order.total_amount), 0)).filter(
            Order.status != '已取消', Order.order_date >= a, Order.order_date <= b).scalar()
        return float(v or 0)

    this_m = round(_range_sum(m_start, now), 2)
    last_m = round(_range_sum(prev_start, prev_end), 2)
    mom = round((this_m - last_m) / last_m * 100, 1) if last_m > 0 else None
    return {
        'farmerCount': Farmer.query.count(),
        'categoryCount': Category.query.count(),
        'originCount': Origin.query.count(),
        'supplyCount': Supply.query.count(),
        'supplyOnSale': Supply.query.filter_by(status='在售').count(),
        'supplyPending': Supply.query.filter_by(status='待审核').count(),
        'intentionCount': Intention.query.count(),
        'intentionOpen': Intention.query.filter_by(status='求购中').count(),
        'orderCount': Order.query.filter(Order.status != '已取消').count(),
        'orderAmount': round(float(amount), 2),
        'monthAmount': this_m,
        'monthChange': mom,
        'lowStockCount': low_stock,
        'announcementCount': Announcement.query.count(),
        'role': 'admin',
    }


@api.route('/api/stats/overview')
@login_required
def stats_overview():
    return ok(build_overview())


@api.route('/api/stats/low-stock')
@admin_required
def stats_low_stock():
    invs = Inventory.query.filter(Inventory.current_qty <= Inventory.warn_qty).all()
    return ok([i.to_dict() for i in invs])


@api.route('/api/stats/charts')
@admin_required
def stats_charts():
    today = date.today()
    labels, y, m = [], today.year, today.month
    for i in range(5, -1, -1):
        mm, yy = m - i, y
        while mm <= 0:
            mm += 12
            yy -= 1
        labels.append('%04d-%02d' % (yy, mm))
    bucket = {}
    for o in Order.query.filter(Order.status != '已取消'):
        if not o.order_date:
            continue
        k = o.order_date.strftime('%Y-%m')
        b = bucket.setdefault(k, [0.0, 0])
        b[0] += o.total_amount or 0
        b[1] += 1
    trend = {'months': labels,
             'amounts': [round(bucket.get(l, [0, 0])[0], 2) for l in labels],
             'counts': [bucket.get(l, [0, 0])[1] for l in labels]}
    cat_map = {}
    for s in Supply.query.filter_by(status='在售'):
        name = s.category.name if s.category else '未分类'
        cat_map[name] = round(cat_map.get(name, 0) + (s.quantity or 0), 1)
    category_dist = [{'name': k, 'value': v} for k, v in cat_map.items()]
    # 成交金额按品类（订单口径）
    oc_rows = (db.session.query(Category.name, db.func.coalesce(db.func.sum(Order.total_amount), 0))
               .join(Supply, Supply.category_id == Category.id)
               .join(Order, Order.supply_id == Supply.id)
               .filter(Order.status != '已取消')
               .group_by(Category.name).all())
    order_cat = [{'name': n or '未分类', 'value': round(float(v), 2)} for n, v in oc_rows]
    invs = Inventory.query.all()
    low = [i for i in invs if i.current_qty <= i.warn_qty]
    st_map = {}
    for it in Intention.query.all():
        st_map[it.status] = st_map.get(it.status, 0) + 1
    return ok({'orderTrend': trend, 'categoryDist': category_dist,
               'orderCatAmount': order_cat,
               'stockStatus': {'low': len(low), 'normal': len(invs) - len(low)},
               'intentionStatus': st_map})
