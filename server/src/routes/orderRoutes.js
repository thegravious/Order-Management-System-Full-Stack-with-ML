
import { Router } from 'express';

import {
  listOrders,
  getOrder,
  createOrder,
  updateOrder,
  setOrderStatus,
  moveToRecycleBin,
  restoreOrder,
  deletePermanently,
} from '../controllers/orderController.js';

const router = Router();

router.get('/', listOrders);
router.post('/', createOrder);

router.get('/:id', getOrder);
router.put('/:id', updateOrder);
router.patch('/:id/status', setOrderStatus);

router.post('/:id/restore', restoreOrder);

router.delete('/:id/permanent', deletePermanently);
router.delete('/:id', moveToRecycleBin);

export default router;
