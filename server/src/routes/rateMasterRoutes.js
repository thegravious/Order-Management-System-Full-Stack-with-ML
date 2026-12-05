import { Router } from 'express';
import {
  listRates,
  getFilters,
  createRate,
  updateRate,
  deleteRate,
  importRates,
} from '../controllers/rateMasterController.js';

const router = Router();

router.get('/', listRates);
router.get('/filters', getFilters);
router.post('/', createRate);
router.post('/import', importRates);
router.put('/:id', updateRate);
router.delete('/:id', deleteRate);

export default router;