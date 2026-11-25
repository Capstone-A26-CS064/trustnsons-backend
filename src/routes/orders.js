import { Router } from 'express'
import { verifyToken } from '../middleware/auth.js'
import {
  createOrder,
  listOrders,
  getOrder,
  confirmOrder,
  cancelOrder,
} from '../controllers/orderController.js'

const router = Router()

router.post('/', createOrder) // publik

router.get('/', verifyToken, listOrders)
router.get('/:id', verifyToken, getOrder)
router.patch('/:id/confirm', verifyToken, confirmOrder)
router.patch('/:id/cancel', verifyToken, cancelOrder)

export default router