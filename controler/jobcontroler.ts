import type { Request, Response } from "express"
const mongoose = require("mongoose");
const Job = require("../models/job");
interface company{
    title:string;
    company:string;
    description:string;
    requiredSkills:string
}
interface Authuser extends Request<{},{},company>{
    user:{
        userId:string;
        role:string
    }
}

// Create a new job
const createJob = async (
    req:Authuser,
    
    res:Response) => {
    try {
        const { title, company, description, requiredSkills } = req.body;

        if (!title || !company || !description) {
            return res.status(400).json({
                message: "Title, company and description are required"
            });
        }

        const skills = Array.isArray(requiredSkills)
            ? requiredSkills
            : [];

        const job = await Job.create({
            title,
            company,
            description,
            requiredSkills: skills,
             user: req.user.userId
        });

        return res.status(201).json({
            success: true,
            message: "Job created successfully",
            job
        });

    } catch (error:unknown) {
        return res.status(500).json({
            success: false,
            message: error instanceof Error ?error.message:"something went wrong"
        });
    }
};

// Fetch saved jobs
const getJobs = async (
    req:Authuser,
    
    
    res:Response) => {
    try {
        const jobs = await Job.find({
    user: req.user.userId
}).sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            jobs
        });

    } catch (error:unknown) {
        return res.status(500).json({
            success: false,
            message: error instanceof Error?error.message:"something went wrong"
        });
    }
};
interface jobidd extends Request<{ jobId: string }> {
    user: {
        userId: string;
        role: string;
    };
}
const deleteSavedJob = async (
    req:jobidd,
    
    res:Response) => {
    try {
        const { jobId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(jobId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid Job ID"
            });
        }

        const deletedJob = await Job.findOneAndDelete({
    _id: jobId,
    user: req.user.userId
});

        if (!deletedJob) {
            return res.status(404).json({
                success: false,
                message: "Job not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Job deleted successfully"
        });

    } catch (error:unknown) {
        console.error("Delete Saved Job Error:", error);

        return res.status(500).json({
            success: false,
            message: error instanceof Error? error.message:"something went wrong"
        });
    }
};


module.exports = {
    createJob,
    getJobs,
    deleteSavedJob
};
