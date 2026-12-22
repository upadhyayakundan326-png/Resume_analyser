//is the user is login or not 
import type { Request, Response,NextFunction  } from "express"
const jwt = require("jsonwebtoken");

interface AuthRequest extends Request{
    user:{
        userId:string;
        role:string
    }
}

const authMiddleware = (req:AuthRequest, res:Response, next:NextFunction ) => {
    try {

        // Cookie se token nikalo
        const token = req.cookies.token;

        // Token nahi hai
        if (!token) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        // Token verify karo
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        // User ki information request mein store
        req.user = decoded;

        // Next controller par jao
        next();

    } catch (error) {

        return res.status(401).json({
            message: "Invalid or expired token"
        });

    }
};

module.exports = authMiddleware;