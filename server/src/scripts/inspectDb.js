import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function inspectDb() {
  try {
    await mongoose.connect(process.env.MONGODB_URI, { dbName: 'homeflow' });
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('--- COLLECTIONS IN MONGODB ATLAS ---');
    for (const c of collections) {
      const count = await mongoose.connection.db.collection(c.name).countDocuments();
      console.log(`* ${c.name}: ${count} records`);
    }
  } catch (err) {
    console.error('Error connecting to MongoDB:', err.message);
  } finally {
    await mongoose.disconnect();
  }
}

inspectDb();

