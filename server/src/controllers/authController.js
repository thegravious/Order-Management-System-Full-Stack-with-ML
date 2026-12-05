import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { logActivity } from '../services/activityLogger.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function signUserToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function formatUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  };
}

export async function getBootstrapStatus(req, res) {
  try {
    const count = await User.countDocuments();
    res.json({ hasUsers: count > 0 });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

export async function setupInitialAdmin(req, res) {
  try {
    const existingCount = await User.countDocuments();
    if (existingCount > 0) {
      return res
        .status(403)
        .json({ message: 'Initial admin already exists. Please log in.' });
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!name || !email || password.length < 6) {
      return res.status(400).json({
        message: 'Name, email, and a password of at least 6 characters are required',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const admin = await User.create({
      name,
      email,
      passwordHash,
      role: 'admin',
      isActive: true,
    });

    const token = signUserToken(admin);
    res.status(201).json({ token, user: formatUser(admin) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

export async function login(req, res) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const token = signUserToken(user);
    res.json({ token, user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

export async function getMe(req, res) {
  res.json({ user: req.user });
}

export async function listUsers(req, res) {
  try {
    const users = await User.find()
      .select('name email role isActive createdAt')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        name: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

export async function createUser(req, res) {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = req.body?.role === 'admin' ? 'admin' : 'staff';

    if (!name || !email || password.length < 6) {
      return res.status(400).json({
        message: 'Name, email, and a password of at least 6 characters are required',
      });
    }

    const exists = await User.findOne({ email });
    if (exists) {
      return res.status(409).json({ message: 'A user with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      isActive: true,
    });

    await logActivity({
      action: 'user_created',
      entityType: 'settings',
      entityId: user._id.toString(),
      title: `Created ${role} user: ${user.name}`,
      details: `${user.email} (${role})`,
    });

    res.status(201).json({ user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

export async function updateUser(req, res) {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name).trim();
      if (nextName) user.name = nextName;
    }

    if (req.body?.role === 'admin' || req.body?.role === 'staff') {
      if (user._id.toString() === req.user.id && req.body.role !== 'admin') {
        return res.status(400).json({ message: 'You cannot remove your own admin role' });
      }
      user.role = req.body.role;
    }

    if (typeof req.body?.isActive === 'boolean') {
      if (user._id.toString() === req.user.id && !req.body.isActive) {
        return res.status(400).json({ message: 'You cannot deactivate your own account' });
      }
      user.isActive = req.body.isActive;
    }

    if (req.body?.password) {
      const nextPassword = String(req.body.password);
      if (nextPassword.length < 6) {
        return res
          .status(400)
          .json({ message: 'Password must be at least 6 characters' });
      }
      user.passwordHash = await bcrypt.hash(nextPassword, 10);
    }

    await user.save();
    res.json({ user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}