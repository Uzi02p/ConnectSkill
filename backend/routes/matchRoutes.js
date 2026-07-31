const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const matchController = require('../controllers/matchController');

router.post('/discover', requireAuth, matchController.discoverMatches);
router.post('/request-credit-learning', requireAuth, matchController.requestCreditLearning);
router.post('/request-credit-teaching', requireAuth, matchController.requestCreditTeaching);
router.get('/', requireAuth, matchController.listMyMatches);
router.post('/:id/accept', requireAuth, matchController.acceptMatch);
router.post('/:id/decline', requireAuth, matchController.declineMatch);

module.exports = router;
