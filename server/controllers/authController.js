import User from '../models/User.js';
import College from '../models/College.js';
import { memoryStore, getDBStatus } from '../config/db.js';
import { generateToken, revokeToken } from '../middleware/authMiddleware.js';
import bcrypt from 'bcryptjs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_SAVED_STATUSES = [
  'Shortlisted',
  'Applied',
  'Entrance Scheduled',
  'Counselling Registered',
  'Admitted',
  'Archived'
];

// @desc    Register new student (public admin registration is never permitted)
// @route   POST /api/auth/register
export const registerUser = async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const profile = req.body?.profile && typeof req.body.profile === 'object' ? req.body.profile : undefined;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide name, email and password' });
    }
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }
    if (!password.trim() || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
    }
    if (password.length > 128) {
      return res.status(400).json({ success: false, message: 'Password must not exceed 128 characters' });
    }

    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const existing = memoryStore.users.find(u => u.email.toLowerCase() === email);
      if (existing) {
        return res.status(409).json({ success: false, message: 'User with this email already exists' });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const newUser = {
        _id: 'usr_' + Date.now(),
        name,
        email,
        password: hashedPassword,
        role: 'student', // Always enforce student role on public registration
        profile: profile || {
          stream: 'PCM',
          class12Percentage: 85,
          category: 'General',
          homeState: 'Delhi',
          preferredCourse: 'B.Tech Computer Science & Engineering',
          annualBudget: 300000,
          needHostel: true,
          entranceExams: { jeeMain: { taken: false }, cuet: { taken: false } }
        },
        savedColleges: []
      };

      memoryStore.users.push(newUser);
      const token = generateToken({ id: newUser._id, email: newUser.email, role: 'student' });

      return res.status(201).json({
        success: true,
        token,
        user: {
          id: newUser._id,
          name: newUser.name,
          email: newUser.email,
          role: 'student',
          profile: newUser.profile,
          savedColleges: newUser.savedColleges
        }
      });
    }

    const userExists = await User.findOne({ email }).lean();
    if (userExists) {
      return res.status(409).json({ success: false, message: 'User with this email already exists' });
    }

    const user = await User.create({
      name,
      email,
      password,
      role: 'student',
      profile: profile || {}
    });

    const token = generateToken({ id: user._id, email: user.email, role: user.role });

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        savedColleges: user.savedColleges
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Registration failed' });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
export const loginUser = async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const user = memoryStore.users.find(u => u.email.toLowerCase() === email);
      if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      const isBcrypt = typeof user.password === 'string' && user.password.startsWith('$2');
      const isMatch = isBcrypt
        ? await bcrypt.compare(password, user.password).catch(() => false)
        : user.password === password;

      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }

      const token = generateToken({ id: user._id || user.email, email: user.email, role: user.role });
      return res.json({
        success: true,
        token,
        user: {
          id: user._id || user.email,
          name: user.name,
          email: user.email,
          role: user.role,
          profile: user.profile,
          savedColleges: user.savedColleges || []
        }
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const token = generateToken({ id: user._id, email: user.email, role: user.role });
    return res.json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        savedColleges: user.savedColleges
      }
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Authentication error' });
  }
};

// @desc    Logout user & revoke active Bearer JWT
// @route   POST /api/auth/logout
export const logoutUser = async (req, res) => {
  try {
    let token = req.token;
    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }
    if (token) {
      revokeToken(token);
    }
    return res.json({ success: true, message: 'Logged out successfully' });
  } catch {
    return res.status(500).json({ success: false, message: 'Logout error' });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
export const getMe = async (req, res) => {
  try {
    const { isDemoMode } = getDBStatus();
    const user = req.user;

    let fullSavedColleges = [];
    if (user.savedColleges && user.savedColleges.length > 0) {
      const savedIds = user.savedColleges.map(sc => sc.collegeId).filter(Boolean);

      const collegesList = isDemoMode
        ? memoryStore.colleges.filter(c => savedIds.includes(c.slug) || savedIds.includes(c._id?.toString()))
        : await College.find({ slug: { $in: savedIds } }).lean();

      fullSavedColleges = user.savedColleges.map(sc => {
        const plain = typeof sc.toObject === 'function' ? sc.toObject() : sc;
        const collegeObj = collegesList.find(
          c => c.slug === plain.collegeId || c._id?.toString() === plain.collegeId
        );
        return {
          ...plain,
          college: collegeObj || null
        };
      });
    }

    return res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile: user.profile,
        savedColleges: fullSavedColleges
      }
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load profile' });
  }
};

// @desc    Update student profile details
// @route   PUT /api/auth/profile
export const updateProfile = async (req, res) => {
  try {
    const profileData = req.body;
    if (!profileData || typeof profileData !== 'object' || Array.isArray(profileData)) {
      return res.status(400).json({ success: false, message: 'Invalid profile payload' });
    }

    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const userIndex = memoryStore.users.findIndex(u => u.email === req.user.email);
      if (userIndex === -1) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      memoryStore.users[userIndex].profile = {
        ...memoryStore.users[userIndex].profile,
        ...profileData
      };
      return res.json({
        success: true,
        message: 'Profile updated successfully',
        profile: memoryStore.users[userIndex].profile
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const existingProfile = typeof user.profile?.toObject === 'function' ? user.profile.toObject() : (user.profile || {});
    user.profile = { ...existingProfile, ...profileData };
    await user.save();
    return res.json({
      success: true,
      message: 'Profile updated successfully',
      profile: user.profile
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to update profile' });
  }
};

// @desc    Save / bookmark a college or update notes/status
// @route   POST /api/auth/saved-colleges
export const saveCollege = async (req, res) => {
  try {
    const collegeId = typeof req.body?.collegeId === 'string' ? req.body.collegeId.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 1000) : '';
    const applicationStatus = ALLOWED_SAVED_STATUSES.includes(req.body?.applicationStatus)
      ? req.body.applicationStatus
      : 'Shortlisted';

    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'College ID is required' });
    }

    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const user = memoryStore.users.find(u => u.email === req.user.email);
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      if (!user.savedColleges) user.savedColleges = [];

      const existingIndex = user.savedColleges.findIndex(sc => sc.collegeId === collegeId);
      if (existingIndex > -1) {
        user.savedColleges[existingIndex].notes = notes;
        user.savedColleges[existingIndex].applicationStatus = applicationStatus;
      } else {
        user.savedColleges.push({ collegeId, notes, applicationStatus, savedAt: new Date() });
      }
      return res.json({ success: true, message: 'Saved colleges updated', savedColleges: user.savedColleges });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const existingIndex = user.savedColleges.findIndex(sc => sc.collegeId === collegeId);
    if (existingIndex > -1) {
      user.savedColleges[existingIndex].notes = notes;
      user.savedColleges[existingIndex].applicationStatus = applicationStatus;
    } else {
      user.savedColleges.push({ collegeId, notes, applicationStatus });
    }
    await user.save();
    return res.json({ success: true, message: 'Saved colleges updated', savedColleges: user.savedColleges });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to save college' });
  }
};

// @desc    Remove saved college
// @route   DELETE /api/auth/saved-colleges/:collegeId
export const removeSavedCollege = async (req, res) => {
  try {
    const { collegeId } = req.params;
    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const user = memoryStore.users.find(u => u.email === req.user.email);
      if (user && user.savedColleges) {
        user.savedColleges = user.savedColleges.filter(sc => sc.collegeId !== collegeId);
      }
      return res.json({ success: true, message: 'Removed from saved colleges' });
    }

    const user = await User.findById(req.user._id);
    if (user) {
      user.savedColleges = user.savedColleges.filter(sc => sc.collegeId !== collegeId);
      await user.save();
    }
    return res.json({ success: true, message: 'Removed from saved colleges' });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to remove saved college' });
  }
};
