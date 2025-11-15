// Script to set all users as active in the database
const mongoose = require('mongoose');
const User = require('./src/models/User');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/aquatron';

async function activateAllUsers() {
  await mongoose.connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true });
  const result = await User.updateMany({}, { $set: { active: true } });
  console.log(`Updated ${result.nModified || result.modifiedCount} users to active.`);
  await mongoose.disconnect();
}

activateAllUsers().catch(err => {
  console.error(err);
  process.exit(1);
});
