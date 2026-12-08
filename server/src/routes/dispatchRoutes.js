
import { Router } from 'express';

import {
  getPendingDispatchProducts,
  createDispatch,
} from '../controllers/dispatchController.js';

const router = Router();

router.get('/pending', getPendingDispatchProducts);
router.post('/', createDispatch);

export default router;
