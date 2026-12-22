
const { Worker } = require("bullmq") as typeof import("bullmq");

type BullJob<T> = import("bullmq").Job<T>;

const redisConnection = require("../config/bullmqRedis");
const Resume = require("../models/resume");
const JobModel = require("../models/job");
const airesult = require("../service/ai_service");

// Job data interface
interface ResumeJobData {
    resumeId: string;
    userId: string;
    jobId: string;
    extractedText: string;
}

// Worker return type
interface WorkerResult {
    success: boolean;
    resumeId: string;
    status: string;
}

const worker = new Worker<ResumeJobData, WorkerResult>(
    "resume-analysis",

    async (job: BullJob<ResumeJobData>): Promise<WorkerResult> => {

        // Controller ke queue.add() se aaya data
        const {
            resumeId,
            userId,
            jobId,
            extractedText
        } = job.data;

        let resume: any = null;

        try {
            console.log("Resume analysis started:", job.id);

            // 1. MongoDB mein resume find karo
            resume = await Resume.findOne({
                _id: resumeId,
                user: userId
            });

            if (!resume) {
                throw new Error("Resume not found");
            }

            // 2. Status processing karo
            resume.status = "processing";
            await resume.save();

            // 3. Extracted text validate karo
            if (
                typeof extractedText !== "string" ||
                !extractedText.trim()
            ) {
                throw new Error("Resume text is empty");
            }

            // 4. Job details MongoDB se lao
            const jobDetails = await JobModel.findById(jobId);

            if (!jobDetails) {
                throw new Error("Job not found");
            }

            // 5. Gemini AI se analysis karwao
            const response = await airesult(
                extractedText,
                jobDetails
            );

            const analysis =
                typeof response === "string"
                    ? JSON.parse(response)
                    : response;

            // 6. AI response validate karo
            if (
                typeof analysis.score !== "number" ||
                !Array.isArray(analysis.skills) ||
                typeof analysis.analysis !== "string" ||
                !Array.isArray(analysis.improvements)
            ) {
                throw new Error("Invalid AI response format");
            }

            // 7. MongoDB mein result update karo
            resume.score = analysis.score;
            resume.skills = analysis.skills;
            resume.analysis = analysis.analysis;
            resume.improvement = analysis.improvements;

            // 8. Analysis complete
            resume.status = "completed";
            await resume.save();

            console.log("Resume analysis completed:", resumeId);

            return {
                success: true,
                resumeId,
                status: "completed"
            };

        } catch (error: unknown) {

            console.error(
                "Worker error:",
                error instanceof Error
                    ? error.message
                    : "Something went wrong"
            );

            if (resume) {
                resume.status = "failed";
                await resume.save();
            }

            // BullMQ ko failure batana
            throw error;
        }
    },

    {
        connection: redisConnection,
        concurrency: 5
    }
);

// Job completed
worker.on(
    "completed",
    (
        job: BullJob<ResumeJobData>,
        result: WorkerResult
    ) => {
        console.log("Job completed:", job.id, result);
    }
);

// Job failed
worker.on(
    "failed",
    (
        job: BullJob<ResumeJobData> | undefined,
        error: Error
    ) => {
        console.error(
            "Job failed:",
            job?.id,
            error.message
        );
    }
);

console.log("Resume Analysis Worker is running");

module.exports = worker;
