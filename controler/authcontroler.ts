
import type { Request, Response } from "express";

const User = require("../models/user");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const sendMail = require("../utilits/sendmail");
const { redisClient } = require("../config/redis");

// ================= TYPES =================

interface SignupBody {
    userName: string;
    email: string;
    password: string;
}

interface LoginBody {
    email: string;
    password: string;
}

interface AuthUser {
    userId: string;
    role: string;
}

interface AuthRequest extends Request {
    user?: AuthUser;
}

// ================= SIGNUP =================

const signup = async (
    req: Request<{}, {}, SignupBody>,
    res: Response
) => {
    try {
        const { userName, email, password } = req.body;
        const otpkey = `otp:${email}`;

        if (!userName || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        const existingUser = await User.findOne({ email }).maxTimeMS(5000);

        if (existingUser) {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const otp = Math.floor(100000 + Math.random() * 900000);

        const otpData = {
            userName,
            email,
            password: hashedPassword,
            otp: otp.toString()
        };

        await redisClient.setEx(
            otpkey,
            300,
            JSON.stringify(otpData)
        );

        await sendMail(
            email,
            "email verification for resume analyzer",
            `your otp is ${otp}`
        );

        return res.status(200).json({
            success: true,
            message: "OTP sent successfully. Please verify your email."
        });

    } catch (error: unknown) {
        console.log("Signup Error:", error);

        return res.status(500).json({
            message: error instanceof Error
                ? error.message
                : "Internal server error"
        });
    }
};

// ================= LOGIN =================

const login = async (
    req: Request<{}, {}, LoginBody>,
    res: Response
) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const isMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!isMatch) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const jwtSecret = process.env.JWT_SECRET;
        const refreshSecret = process.env.REFRESH_TOKEN_SECRET;

        if (!jwtSecret || !refreshSecret) {
            throw new Error("JWT secrets are missing");
        }

        const userId = user._id.toString();

        const accesstoken = jwt.sign(
            {
                userId,
                role: user.role
            },
            jwtSecret,
            {
                expiresIn: "1d"
            }
        );

        const refreshtoken = jwt.sign(
            {
                userId,
                role: user.role
            },
            refreshSecret,
            {
                expiresIn: "7d"
            }
        );

        const isProduction = process.env.NODE_ENV === "production";

        res.cookie("token", accesstoken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? "none" : "lax",
            maxAge: 24 * 60 * 60 * 1000
        });

        res.cookie("refreshToken", refreshtoken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? "none" : "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        return res.status(200).json({
            message: "Login successful",
            accesstoken,
            refreshtoken
        });

    } catch (error: unknown) {
        console.log("Login Error:", error);

        return res.status(500).json({
            message: error instanceof Error
                ? error.message
                : "Internal server error"
        });
    }
};

// ================= REFRESH TOKEN =================

const refresh = async (
    req: Request,
    res: Response
) => {
    try {
        const refreshToken = req.cookies?.refreshToken;

        if (!refreshToken) {
            return res.status(401).json({
                message: "Refresh token missing"
            });
        }

        const refreshSecret = process.env.REFRESH_TOKEN_SECRET;
        const jwtSecret = process.env.JWT_SECRET;

        if (!refreshSecret || !jwtSecret) {
            throw new Error("JWT secrets are missing");
        }

        const decoded = jwt.verify(
            refreshToken,
            refreshSecret
        );

        if (
            typeof decoded === "string" ||
            typeof decoded.userId !== "string" ||
            typeof decoded.role !== "string"
        ) {
            return res.status(401).json({
                message: "Invalid refresh token"
            });
        }

        const newAccessToken = jwt.sign(
            {
                userId: decoded.userId,
                role: decoded.role
            },
            jwtSecret,
            {
                expiresIn: "1d"
            }
        );

        const isProduction = process.env.NODE_ENV === "production";

        res.cookie("token", newAccessToken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? "none" : "lax",
            maxAge: 24 * 60 * 60 * 1000
        });

        return res.json({
            message: "Access token refreshed"
        });

    } catch (error: unknown) {
        return res.status(401).json({
            message: "Invalid or expired refresh token"
        });
    }
};

// ================= LOGOUT =================

const logout = async (
    req: Request,
    res: Response
) => {
    res.clearCookie("token");
    res.clearCookie("refreshToken");

    return res.json({
        message: "Logout successful"
    });
};

// ================= PROFILE =================

const profile = async (
    req: AuthRequest,
    res: Response
) => {
    return res.json({
        message: "This is your profile",
        user: req.user
    });
};

// ================= EXPORT =================

module.exports = {
    signup,
    login,
    logout,
    profile,
    refresh
};
