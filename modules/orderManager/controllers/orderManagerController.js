const OrderManagerRegister = require('../../../models/OrderManager/order-manager-register');
const OrderManagerModel = require('../../../models/OrderManager/order-manager-get-all');
const OrderManagerDelete = require('../../../models/OrderManager/order-manager-delete');
const { successResponse, errorResponse } = require('../../../utils/response');
const { validateCreateOrder, validateDeleteOrder } = require('../../../utils/validation');

class OrderManagerController {
  static async create(req, res) {
    try {
      const { error } = validateCreateOrder(req.body);
      if (error) return res.status(400).json(errorResponse(error.details[0].message));

      const orderData = req.body;
      const charges = ['transportation_charges','express_charges','challan_charges','cod_charges'].map(k=>Number(orderData[k]??0));
      if (charges.some(n=>n<0)) return res.status(400).json(errorResponse('Invalid charges'));
      const gross = charges.reduce((s,n)=>s+n,0);
      const deduction = await require('../../workspace/booking').discount(orderData.applied_coupon,gross);
      const gst = Number(orderData.gst_percentage);
      const expected = (gross-deduction)*(1+gst/100);
      if (Math.abs(deduction-Number(orderData.coupon_discount||0))>0.01 || gst<0 ||
          Math.abs(expected-Number(orderData.final_payable))>0.51) {
        return res.status(400).json(errorResponse('Review the discount and order total, then retry.'));
      }
      if (req.user.role === 'customer') orderData.customer_id = req.user.id;
      const order = await OrderManagerRegister.createOrder(orderData);

      return res.status(201).json(successResponse(order, 'Order created successfully'));
    } catch (err) {
      if (err.httpStatus || err.message.startsWith('Insufficient')) return res.status(400).json(errorResponse(err.message));
      console.error('Error creating order:', err.code);
      return res.status(500).json(errorResponse(err.message));
    }
  }

  static async getAll(req, res) {
    try {
      const orders = req.user.role === 'customer' ? await OrderManagerModel.getOrdersByCustomerId(req.user.id) : await OrderManagerModel.getAllOrders();
      return res.status(200).json(successResponse(orders, 'Orders fetched successfully'));
    } catch (err) {
      return res.status(500).json(errorResponse(err.message));
    }
  }

  static async getById(req, res) {
    try {
      const { order_id } = req.params;
      const order = await OrderManagerModel.getOrderById(order_id);
      if (!order || (req.user.role === 'customer' && order.customer_id !== req.user.id)) {
        return res.status(404).json(errorResponse('Order not found'));
      }
      return res.status(200).json(successResponse(order, 'Order fetched successfully'));
    } catch (err) {
      return res.status(500).json(errorResponse(err.message));
    }
  }

  static async getByCustomerId(req, res) {
    try {
      const { customer_id } = req.params;
      if (req.user.role === 'customer' && customer_id !== req.user.id) return res.sendStatus(403);
      const orders = await OrderManagerModel.getOrdersByCustomerId(customer_id);
      return res.status(200).json(successResponse(orders, 'Orders fetched successfully'));
    } catch (err) {
      return res.status(500).json(errorResponse(err.message));
    }
  }

  static async delete(req, res) {
    try {
      const { error } = validateDeleteOrder(req.params);
      if (error) {
        return res.status(400).json(errorResponse(error.details[0].message));
      }

      const { order_id } = req.params;
      const deletedOrder = await OrderManagerDelete.deleteOrder(order_id);

      if (!deletedOrder) {
        return res.status(404).json(errorResponse('Order not found'));
      }

      return res
        .status(200)
        .json(successResponse(deletedOrder, 'Order deleted & refunded successfully'));
    } catch (err) {
      return res.status(500).json(errorResponse(err.message));
    }
  }

}

module.exports = OrderManagerController;
