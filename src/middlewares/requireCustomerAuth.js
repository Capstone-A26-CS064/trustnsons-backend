import jwt from 'jsonwebtoken';

export function requireCustomerAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
        return res.status(401).json({
            status: 'error',
            message: 'Silakan masuk terlebih dahulu untuk mengakses Pesanan Saya.',
        });
    }

    try {
        const secret = process.env.CUSTOMER_JWT_SECRET || process.env.JWT_SECRET;
        const decoded = jwt.verify(token, secret);

        if (decoded.role !== 'customer' || !decoded.userId) {
            return res.status(403).json({
                status: 'error',
                message: 'Akses ditolak. Token tidak valid untuk akun pembeli.',
            });
        }

        req.customer = {
            id: decoded.userId,
            email: decoded.email,
            role: decoded.role,
        };
        return next();
    } catch {
        return res.status(401).json({
            status: 'error',
            message: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan masuk kembali.',
        });
    }
}