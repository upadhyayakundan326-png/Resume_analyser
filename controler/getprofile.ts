import type { Request, Response } from "express"
const User = require("../models/user")


 interface AuthRequest extends Request {
    user: {
        userId: string;
        role: string;
    };
}
 const getProfile = async (
    req:AuthRequest,
    res:Response
) => {
    try {

        const user = await User.findById(req.user.userId)
            .select("-password");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User not found"
            });
        }

        return res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Profile fetching failed"
        });
    }
};
module.exports={getProfile}