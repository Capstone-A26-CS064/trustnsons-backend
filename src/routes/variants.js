import { Router } from 'express'
import { verifyToken } from '../middleware/auth.js'
import { updateStok } from '../controllers/productController.js'

const router = Router()
router.patch('/:id', verifyToken, updateStok)

export default router