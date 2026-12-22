const express = require('express');
const router = express.Router();
const WalletManagerController = require('../controllers/WalletManagerController');
const WalletBankingDetailsController = require('../controllers/WalletBankingDetailsController');
const WalletManualRechargeController = require('../controllers/WalletManualRechargeController');
const { authMiddleware } = require('../../../utils/authMiddleware');
const pool = require('../../../config/db');
const path = require('node:path');

router.get('/images/:kind/:id', authMiddleware(['admin','customer']), async (req,res,next) => {
  const {kind,id} = req.params;
  const admin = req.user.role === 'admin';
  try {
    let result;
    if (kind === 'bank' && /^\d{1,9}$/.test(id)) {
      result = await pool.query("SELECT qr_code_image AS image FROM banking_details WHERE bank_id=$1 AND ($2 OR status='Active')", [id,admin]);
    } else if (kind === 'receipt') {
      result = await pool.query('SELECT screenshot AS image FROM manual_recharge_requests WHERE request_id=$1 AND ($2 OR customer_id=$3)', [id,admin,req.user.id]);
    }
    const file = path.win32.basename(result?.rows[0]?.image || '');
    if (!/^(qr_code_image|screenshot)-\d+-\d+\.(png|jpe?g)$/i.test(file)) return res.sendStatus(404);
    res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    return res.sendFile(file,{root:path.resolve('uploads')},err => {
      if (err && !res.headersSent) res.sendStatus(err.statusCode === 404 ? 404 : 500);
    });
  } catch (err) { next(err); }
});

const upload = require('../../../utils/fileUpload');


/* ===========================
   Wallet Banking Details Routes
=========================== */
// Admin APIs
router.post(
    '/banking-details',
    authMiddleware(['admin']),
    upload.single('qr_code_image'),
    WalletBankingDetailsController.createBankingDetails
);
router.put(
    '/banking-details/:bankId',
    authMiddleware(['admin']),
    upload.single('qr_code_image'),
    WalletBankingDetailsController.updateBankingDetails
);
router.delete(
    '/banking-details/:bankId',
    authMiddleware(['admin']),
    WalletBankingDetailsController.deleteBankingDetails
);

// Admin & Customer
router.get(
    '/banking-details',
    authMiddleware(['admin', 'customer']),
    WalletBankingDetailsController.getBankingDetails
);

/* ===========================
   Wallet Manual Recharge Routes
=========================== */
// Customer
router.post(
    '/recharge-request',
    authMiddleware(['customer']),
    upload.single('screenshot'),
    WalletManualRechargeController.createRechargeRequest
);
router.get(
    '/recharge-requests-customer/:customerId',
    authMiddleware(['admin', 'customer']),
    WalletManualRechargeController.getCustomerRechargeRequests
);

// Admin
router.get(
    '/recharge-requests',
    authMiddleware(['admin']),
    WalletManualRechargeController.getAllRechargeRequests
);
router.get(
    '/recharge-requests/:requestId',
    authMiddleware(['admin']),
    WalletManualRechargeController.getRechargeRequestById
);
router.post(
    '/recharge-requests/:requestId',
    authMiddleware(['admin']),
    upload.none(),
    WalletManualRechargeController.handleRechargeRequest
);
router.get(
    '/pending-recharge-count',
    authMiddleware(['admin']),
    WalletManualRechargeController.getPendingRechargeCount
);

/* ===========================
   Wallet Manager Routes
=========================== */
// ✅ Admin APIs
router.post('/register', authMiddleware(['admin']), WalletManagerController.createTransaction);
router.get('/all', authMiddleware(['admin']), WalletManagerController.getAll);

// ✅ Customer API
router.get(
    '/manual-recharge-request-history',
    authMiddleware(['customer']),
    WalletManualRechargeController.getManualRechargeRequestHistory
);
router.get('/:customerId', authMiddleware(['customer', 'admin']), WalletManagerController.getCustomerHistory);
// ✅ Add in your wallet routes file



module.exports = router;
