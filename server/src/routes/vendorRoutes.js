import { Router } from 'express';
import {
  listVendors,
  getVendor,
  createVendor,
  updateVendor,
  setVendorStatus,
  deleteVendor,
} from '../controllers/vendorController.js';

const router = Router();

router.get('/', listVendors);
router.post('/', createVendor);
router.get('/:id', getVendor);
router.put('/:id', updateVendor);
router.patch('/:id/status', setVendorStatus);
router.delete('/:id', deleteVendor);

export default router;