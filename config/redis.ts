const { createClient } = require("redis");

const redisClient = createClient({
    url: process.env.REDIS_URL 
    
});

redisClient.on("error", (err:Error) => {
    console.log("Redis Error:", err);
});

const connectRedis = async () => {
    try {
        await redisClient.connect();
        console.log("Redis Connected");
    } catch (error) {
        console.log("Redis Connection Failed:", error instanceof Error);
    }
};

module.exports = {
    redisClient,
    connectRedis
};