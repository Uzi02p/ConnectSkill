const express = require('express');
const router = express.Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { volunteerDocUpload } = require('../middleware/upload');
const volunteerController = require('../controllers/volunteerController');

router.post('/upload', requireAuth, volunteerDocUpload.single('file'), volunteerController.upload);
router.post('/verify', requireAuth, volunteerController.submitVerification);
router.get('/pending', requireAuth, requireRole('admin'), volunteerController.listPending);
router.post('/:userId/review', requireAuth, requireRole('admin'), volunteerController.reviewVerification);

module.exports = router;
