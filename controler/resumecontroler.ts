
type Request = import("express").Request;
type Response = import("express").Response;

const Resume = require("../models/resume");
const Job = require("../models/job");
const cloudinary = require("../config/cloudinary");
const { PDFParse } = require("pdf-parse");
const { createWorker } = require("tesseract.js");
const redisQueue = require("../queues/queues");

// Custom Request Interface
interface AuthRequest extends Request {
    user: {
        userId: string;
        role: string;
    };

    file?: {
        mimetype: string;
        buffer: Buffer;
        originalname: string;
    };
}

const uploadResume = async (
    req: AuthRequest,
    res: Response
): Promise<Response> => {
    try {

        // 1. Check resume file
        if (!req.file) {
            return res.status(400).json({
                message: "Resume file is required"
            });
        }

        // 2. Get jobId
        const { jobId } = req.body as {
            jobId?: string;
        };

        if (!jobId) {
            return res.status(400).json({
                message: "Job ID is required"
            });
        }

        // 3. Find job
        const job = await Job.findById(jobId);

        if (!job) {
            return res.status(404).json({
                message: "Job not found"
            });
        }

        // 4. Extract text
        let extractedText: string = "";

        // PDF parsing
        if (req.file.mimetype === "application/pdf") {

            const parser = new PDFParse({
                data: req.file.buffer
            });

            try {
                const resultText = await parser.getText();

                extractedText = resultText.text;

            } finally {
                await parser.destroy();
            }
        }

        // Image OCR
        else if (
            [
                "image/jpeg",
                "image/png",
                "image/webp"
            ].includes(req.file.mimetype)
        ) {

            const ocrWorker = await createWorker("eng");

            try {
                const answer = await ocrWorker.recognize(
                    req.file.buffer
                );

                extractedText = answer.data.text;

            } finally {
                await ocrWorker.terminate();
            }
        }

        // Unsupported file
        else {
            return res.status(400).json({
                message: "Unsupported resume file type"
            });
        }

        // 5. Check extracted text
        if (!extractedText || !extractedText.trim()) {
            return res.status(400).json({
                message: "Could not extract text from resume"
            });
        }

        // 6. Upload to Cloudinary
        const result: { secure_url: string } = await new Promise(
            (resolve, reject) => {

                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "resume_analyzer",
                        resource_type: "raw"
                    },

                    (
                        error: unknown,
                        uploadResult: { secure_url: string } | undefined
                    ) => {

                        if (error) {
                            reject(error);
                        } else if (uploadResult) {
                            resolve(uploadResult);
                        } else {
                            reject(
                                new Error("Cloudinary upload failed")
                            );
                        }
                    }
                );

                stream.end(req.file!.buffer);
            }
        );

        // 7. Save resume in MongoDB
        const newResume = await Resume.create({
            user: req.user.userId,
            resumeName: req.file.originalname,
            fileUrl: result.secure_url,

            score: 0,
            skills: [],
            analysis: "",
            improvement: [],

            status: "queued"
        });

        // 8. Add task to Redis Queue
        try {

            await redisQueue.add("analyze", {
                userId: req.user.userId,
                resumeId: newResume._id.toString(),
                jobId: job._id.toString(),
                extractedText
            });

        } catch (error: unknown) {

            newResume.status = "failed";
            await newResume.save();

            throw error;
        }

        // 9. Response
        return res.status(202).json({
            success: true,
            message: "Resume uploaded. Analysis queued.",
            status: "queued",
            resume: newResume
        });

    } catch (error: unknown) {

        console.error("Upload error:", error);

        return res.status(500).json({
            success: false,
            message:
                error instanceof Error
                    ? error.message
                    : "Internal server error"
        });
    }
};

module.exports = {
    uploadResume
};
