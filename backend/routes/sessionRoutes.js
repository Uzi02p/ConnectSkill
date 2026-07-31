const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const sessionController = require('../controllers/sessionController');

router.post('/', requireAuth, sessionController.scheduleSession);
router.get('/by-swap/:swapRequestId', requireAuth, sessionController.getSessionBySwap);
router.get('/stats/me', requireAuth, sessionController.getMyStats);
router.get('/:id', requireAuth, sessionController.getSession);
router.post('/:id/complete', requireAuth, sessionController.completeSession);
router.patch('/:id/board-state', requireAuth, sessionController.updateBoardState);
router.patch('/:id/teacher', requireAuth, sessionController.updateTeacher);

module.exports = router;
