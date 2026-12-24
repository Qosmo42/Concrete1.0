# -*- coding: utf-8 -*-
"""数据模型层：乡村特色农产品产销信息管理系统 —— 共 9 张数据表"""
from datetime import datetime
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash

db = SQLAlchemy()


def _dt(v):
    return v.strftime('%Y-%m-%d %H:%M') if v else ''


def _d(v):
    return v.strftime('%Y-%m-%d') if v else ''


class User(db.Model):
    """系统用户（admin 管理员 / farmer 农户 / buyer 采购商）"""
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), unique=True, nullable=False, comment='登录名')
    password_hash = db.Column(db.String(256), nullable=False, comment='密码散列')
    role = db.Column(db.String(20), nullable=False, default='buyer', comment='角色')
    real_name = db.Column(db.String(50), comment='姓名')
    phone = db.Column(db.String(20), comment='联系电话')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='创建时间')

    def set_password(self, raw):
        self.password_hash = generate_password_hash(raw)

    def check_password(self, raw):
        return check_password_hash(self.password_hash, raw)

    def to_dict(self):
        return {'id': self.id, 'username': self.username, 'role': self.role,
                'realName': self.real_name, 'phone': self.phone,
                'createdAt': _dt(self.created_at)}


class Farmer(db.Model):
    """农户档案"""
    __tablename__ = 'farmers'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), unique=True,
                        comment='关联登录账号（农户数据归属依据）')
    name = db.Column(db.String(50), nullable=False, comment='姓名')
    gender = db.Column(db.String(10), default='男', comment='性别')
    age = db.Column(db.Integer, comment='年龄')
    phone = db.Column(db.String(20), comment='联系电话')
    id_card = db.Column(db.String(32), comment='身份证号')
    village = db.Column(db.String(100), comment='所在村组')
    county = db.Column(db.String(100), comment='所在县区')
    main_crop = db.Column(db.String(100), comment='主营农产品')
    plant_area = db.Column(db.Float, default=0, comment='种植面积(亩)')
    bank_account = db.Column(db.String(50), comment='惠农一卡通号')
    status = db.Column(db.String(20), default='正常', comment='状态: 正常/停用')
    remark = db.Column(db.Text, comment='备注')
    created_at = db.Column(db.DateTime, default=datetime.now)

    def to_dict(self):
        return {'id': self.id, 'name': self.name, 'gender': self.gender, 'age': self.age,
                'phone': self.phone, 'idCard': self.id_card, 'village': self.village,
                'county': self.county, 'mainCrop': self.main_crop, 'plantArea': self.plant_area,
                'bankAccount': self.bank_account, 'status': self.status, 'remark': self.remark,
                'createdAt': _dt(self.created_at)}


class Category(db.Model):
    """农产品品类"""
    __tablename__ = 'categories'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False, comment='品类名称')
    unit = db.Column(db.String(20), default='斤', comment='计量单位')
    ref_price_low = db.Column(db.Float, comment='参考价下限(元/单位)')
    ref_price_high = db.Column(db.Float, comment='参考价上限(元/单位)')
    storage = db.Column(db.String(50), comment='储存方式')
    description = db.Column(db.Text, comment='品类介绍')
    created_at = db.Column(db.DateTime, default=datetime.now)

    def to_dict(self):
        return {'id': self.id, 'name': self.name, 'unit': self.unit,
                'refPriceLow': self.ref_price_low, 'refPriceHigh': self.ref_price_high,
                'storage': self.storage, 'description': self.description,
                'createdAt': _dt(self.created_at)}


class Origin(db.Model):
    """产地信息"""
    __tablename__ = 'origins'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False, comment='产地/基地名称')
    region = db.Column(db.String(100), comment='所属区域')
    area = db.Column(db.Float, default=0, comment='基地面积(亩)')
    features = db.Column(db.Text, comment='气候土壤特点')
    cert = db.Column(db.String(50), comment='认证: 无公害/绿色食品/有机认证/地理标志')
    contact = db.Column(db.String(50), comment='负责人及电话')
    created_at = db.Column(db.DateTime, default=datetime.now)

    def to_dict(self):
        return {'id': self.id, 'name': self.name, 'region': self.region, 'area': self.area,
                'features': self.features, 'cert': self.cert, 'contact': self.contact,
                'createdAt': _dt(self.created_at)}


class Supply(db.Model):
    """供货登记（农户上架的农产品货源）"""
    __tablename__ = 'supplies'
    id = db.Column(db.Integer, primary_key=True)
    farmer_id = db.Column(db.Integer, db.ForeignKey('farmers.id'), comment='农户')
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'), comment='品类')
    origin_id = db.Column(db.Integer, db.ForeignKey('origins.id'), comment='产地')
    product_name = db.Column(db.String(100), nullable=False, comment='产品名称')
    quantity = db.Column(db.Float, nullable=False, default=0, comment='供货数量')
    unit = db.Column(db.String(20), default='斤', comment='单位')
    price = db.Column(db.Float, nullable=False, default=0, comment='报价(元/单位)')
    quality_grade = db.Column(db.String(20), default='一级', comment='品质等级')
    harvest_date = db.Column(db.Date, comment='采收日期')
    status = db.Column(db.String(20), default='待审核', comment='状态: 待审核/在售/已下架')
    description = db.Column(db.Text, comment='产品描述/卖点文案')
    created_at = db.Column(db.DateTime, default=datetime.now)

    farmer = db.relationship('Farmer', lazy=True)
    category = db.relationship('Category', lazy=True)
    origin = db.relationship('Origin', lazy=True)

    def to_dict(self):
        return {'id': self.id, 'farmerId': self.farmer_id, 'categoryId': self.category_id,
                'originId': self.origin_id, 'productName': self.product_name,
                'farmerName': self.farmer.name if self.farmer else '',
                'categoryName': self.category.name if self.category else '',
                'originName': self.origin.name if self.origin else '',
                'quantity': self.quantity, 'unit': self.unit, 'price': self.price,
                'qualityGrade': self.quality_grade, 'harvestDate': _d(self.harvest_date),
                'status': self.status, 'description': self.description,
                'createdAt': _dt(self.created_at)}


class Intention(db.Model):
    """采购意向（采购商发布的求购信息）"""
    __tablename__ = 'intentions'
    id = db.Column(db.Integer, primary_key=True)
    buyer_name = db.Column(db.String(50), nullable=False, comment='采购商/联系人')
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), comment='发布账号（意向数据归属依据）')
    company = db.Column(db.String(100), comment='采购单位')
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'), comment='意向品类')
    keyword = db.Column(db.String(100), comment='产品关键词')
    quantity = db.Column(db.Float, nullable=False, default=0, comment='需求数量')
    expected_price = db.Column(db.Float, comment='期望价格(元/单位)')
    deadline = db.Column(db.Date, comment='采购截止日期')
    contact = db.Column(db.String(50), comment='联系方式')
    status = db.Column(db.String(20), default='求购中', comment='状态: 求购中/已成交/已关闭')
    remark = db.Column(db.Text, comment='其他要求')
    created_at = db.Column(db.DateTime, default=datetime.now)

    category = db.relationship('Category', lazy=True)

    def to_dict(self):
        return {'id': self.id, 'buyerName': self.buyer_name, 'company': self.company,
                'categoryId': self.category_id,
                'categoryName': self.category.name if self.category else '',
                'keyword': self.keyword, 'quantity': self.quantity,
                'expectedPrice': self.expected_price, 'deadline': _d(self.deadline),
                'contact': self.contact, 'status': self.status, 'remark': self.remark,
                'createdAt': _dt(self.created_at)}


class Order(db.Model):
    """订单记录"""
    __tablename__ = 'orders'
    id = db.Column(db.Integer, primary_key=True)
    order_no = db.Column(db.String(32), unique=True, nullable=False, comment='订单编号')
    supply_id = db.Column(db.Integer, db.ForeignKey('supplies.id'), comment='关联货源')
    intention_id = db.Column(db.Integer, db.ForeignKey('intentions.id'), comment='关联采购意向')
    buyer_name = db.Column(db.String(50), nullable=False, comment='采购方')
    product_name = db.Column(db.String(100), comment='产品名称')
    quantity = db.Column(db.Float, nullable=False, default=0, comment='成交数量')
    unit = db.Column(db.String(20), default='斤', comment='单位')
    unit_price = db.Column(db.Float, nullable=False, default=0, comment='成交单价')
    total_amount = db.Column(db.Float, nullable=False, default=0, comment='总金额')
    status = db.Column(db.String(20), default='待确认', comment='状态: 待确认/已发货/已完成/已取消')
    order_date = db.Column(db.Date, comment='下单日期')
    remark = db.Column(db.Text, comment='备注')
    created_at = db.Column(db.DateTime, default=datetime.now)

    def to_dict(self):
        return {'id': self.id, 'orderNo': self.order_no, 'supplyId': self.supply_id,
                'intentionId': self.intention_id, 'buyerName': self.buyer_name,
                'productName': self.product_name, 'quantity': self.quantity,
                'unit': self.unit, 'unitPrice': self.unit_price,
                'totalAmount': self.total_amount, 'status': self.status,
                'orderDate': _d(self.order_date), 'remark': self.remark,
                'createdAt': _dt(self.created_at)}


class Inventory(db.Model):
    """库存台账"""
    __tablename__ = 'inventory'
    id = db.Column(db.Integer, primary_key=True)
    supply_id = db.Column(db.Integer, db.ForeignKey('supplies.id'), comment='关联货源')
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'), comment='品类')
    warehouse = db.Column(db.String(100), default='乡级仓储中心', comment='仓库位置')
    current_qty = db.Column(db.Float, nullable=False, default=0, comment='当前库存量')
    warn_qty = db.Column(db.Float, default=100, comment='预警阈值')
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now)

    supply = db.relationship('Supply', lazy=True)
    category = db.relationship('Category', lazy=True)

    def to_dict(self):
        return {'id': self.id, 'supplyId': self.supply_id, 'categoryId': self.category_id,
                'productName': self.supply.product_name if self.supply else '',
                'categoryName': self.category.name if self.category else '',
                'warehouse': self.warehouse, 'currentQty': self.current_qty,
                'warnQty': self.warn_qty, 'unit': self.supply.unit if self.supply else '斤',
                'low': (self.current_qty <= self.warn_qty),
                'updatedAt': _dt(self.updated_at)}


class OpLog(db.Model):
    """操作日志（审计追踪：谁在何时对哪个模块做了什么）"""
    __tablename__ = 'op_logs'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), comment='操作人')
    role = db.Column(db.String(20), comment='角色')
    module = db.Column(db.String(30), comment='功能模块')
    action = db.Column(db.String(30), comment='动作：登录/新增/修改/删除/审核/状态/调整/导出/AI')
    detail = db.Column(db.Text, comment='详情')
    ip = db.Column(db.String(50), comment='来源 IP')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='操作时间')

    def to_dict(self):
        return {'id': self.id, 'username': self.username, 'role': self.role,
                'module': self.module, 'action': self.action, 'detail': self.detail,
                'ip': self.ip, 'createdAt': _dt(self.created_at)}


class Announcement(db.Model):
    """助农公告"""
    __tablename__ = 'announcements'
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False, comment='标题')
    content = db.Column(db.Text, nullable=False, comment='正文')
    a_type = db.Column(db.String(20), default='政策扶持', comment='类型')
    publisher = db.Column(db.String(50), default='系统管理员', comment='发布人')
    is_pinned = db.Column(db.Boolean, default=False, comment='是否置顶')
    created_at = db.Column(db.DateTime, default=datetime.now)

    def to_dict(self):
        return {'id': self.id, 'title': self.title, 'content': self.content,
                'aType': self.a_type, 'publisher': self.publisher,
                'isPinned': bool(self.is_pinned), 'createdAt': _dt(self.created_at)}
