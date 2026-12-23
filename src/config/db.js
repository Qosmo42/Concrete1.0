import mongoose from "mongoose";
import { MongoClient } from "mongodb";
import { env } from "./env.js";

let mongoClient = null;
let mongoDb = null;

export function getDb() {
  if (!mongoDb) throw new Error("Database is not connected yet");
  return mongoDb;
}

export function getMongoClient() {
  if (!mongoClient) throw new Error("Database is not connected yet");
  return mongoClient;
}

export async function connectDatabases() {
  if (!env.mongoUri) {
    throw new Error("MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB URI.");
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(env.mongoUri, { dbName: env.dbName });

  mongoClient = new MongoClient(env.mongoUri);
  await mongoClient.connect();
  mongoDb = mongoClient.db(env.dbName);

  console.info(`[db] connected to ${env.dbName}`);
}

export async function disconnectDatabases() {
  await Promise.all([mongoose.disconnect(), mongoClient?.close()]);
  mongoClient = null;
  mongoDb = null;
}
