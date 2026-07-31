const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { boardImageUpload } = require('../middleware/upload');
const boardController = require('../controllers/boardController');

router.post('/upload', requireAuth, boardImageUpload.single('file'), boardController.upload);

module.exports = router;
