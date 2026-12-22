import dns from 'dns';
import mongoose from 'mongoose';
import { env } from './env';

// Some ISPs/routers block SRV lookups; use public DNS for Node
dns.setServers(['8.8.8.8', '1.1.1.1']);

export async function connectDB() {
  await mongoose.connect(env.mongoUri);
  console.log('MongoDB connected');
}