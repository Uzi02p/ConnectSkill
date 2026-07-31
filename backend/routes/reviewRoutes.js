const express = require('express');
const router = express.Router();
const reviewController = require('../controllers/reviewController');

router.get('/token/:token', reviewController.getReviewByToken);
router.post('/token/:token', reviewController.submitReview);
router.get('/user/:userId', reviewController.getReviewsForUser);

module.exports = router;
