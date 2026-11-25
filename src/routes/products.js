import { Router } from 'express'
import { verifyToken } from '../middleware/auth.js'
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  tambahVarian,
} from '../controllers/productController.js'

const router = Router()

router.get('/', listProducts)
router.get('/:id', getProduct)

router.post('/', verifyToken, createProduct)
router.put('/:id', verifyToken, updateProduct)
router.delete('/:id', verifyToken, deleteProduct)
router.post('/:id/variants', verifyToken, tambahVarian)

export default router