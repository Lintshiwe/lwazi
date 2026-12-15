import { describe, expect, it } from 'vitest';
import {
  formatOwnerCareRequest,
  formatOwnerPendingReason,
  formatOwnerWaitingReason,
  isOwnerCareSender,
  isOwnerRequest,
  ownerChatStatus,
  parseOwnerCareCommand,
  parseOwnerPendingReason,
  parseOwnerWaitingReason,
  OWNER_ACTIVE,
} from './owner-relay';

describe('owner relay helpers', () => {
  it('detects natural owner and human requests', () => {
    expect(isOwnerRequest('Can I talk to the owner please?')).toBe(true);
    expect(isOwnerRequest('I want to speak to the seller')).toBe(true);
    expect(isOwnerRequest('connect me with the manager')).toBe(true);
    expect(isOwnerRequest('owner')).toBe(true);
    expect(isOwnerRequest('Talk to a Human')).toBe(true);
    expect(isOwnerRequest('Can I get a real person')).toBe(true);
    expect(isOwnerRequest('I want customer care')).toBe(true);
    expect(isOwnerRequest('customer care')).toBe(true);
  });

  it('ignores normal product and service questions', () => {
    expect(isOwnerRequest('How much is a beard trim?')).toBe(false);
    expect(isOwnerRequest('What time do you close?')).toBe(false);
    expect(isOwnerRequest('Do you have this sneaker in size 9?')).toBe(false);
    expect(isOwnerRequest('')).toBe(false);
  });

  it('round-trips waiting queue timestamps in sortable fixed-width form', () => {
    const reason = formatOwnerWaitingReason(1797328353943);
    expect(reason).toBe('owner_waiting:1797328353943');
    expect(parseOwnerWaitingReason(reason)).toBe(1797328353943);
    expect(parseOwnerWaitingReason('owner_waiting:bad')).toBeNull();
    expect(parseOwnerWaitingReason(null)).toBeNull();
    const earlier = formatOwnerWaitingReason(999);
    const later = formatOwnerWaitingReason(1000);
    expect([later, earlier].sort()).toEqual([earlier, later]);
  });

  it('reports owner chat status', () => {
    expect(ownerChatStatus(OWNER_ACTIVE)).toBe('active');
    expect(ownerChatStatus(formatOwnerPendingReason(41))).toBe('pending');
    expect(ownerChatStatus(formatOwnerWaitingReason(42))).toBe('waiting');
    expect(ownerChatStatus('Customer asked for refund')).toBe('none');
    expect(ownerChatStatus(null)).toBe('none');
  });

  it('matches the owner/customer-care sender even when WhatsApp uses a LID chat id', () => {
    const gowsOwnerPayload = {
      from: '96044159377446@lid',
      _data: { Info: { Chat: '96044159377446@lid', Sender: '96044159377446@lid', SenderAlt: '27714513588@s.whatsapp.net' } },
    };
    expect(isOwnerCareSender('27714513588', '96044159377446@lid', gowsOwnerPayload)).toBe(true);
    expect(isOwnerCareSender('27714513588', '30356896002281@lid', { from: '30356896002281@lid' })).toBe(false);
    expect(isOwnerCareSender('27714513588', '27714513588@c.us')).toBe(true);
    expect(isOwnerCareSender('27714513588', '96044159377446@lid')).toBe(false);
    expect(isOwnerCareSender(null, '27714513588@c.us')).toBe(false);
  });

  it('parses owner/customer-care WhatsApp commands', () => {
    expect(parseOwnerCareCommand('ACCEPT')).toBe('accept');
    expect(parseOwnerCareCommand('accept please')).toBe('accept');
    expect(parseOwnerCareCommand('START')).toBe('accept');
    expect(parseOwnerCareCommand('DECLINE')).toBe('decline');
    expect(parseOwnerCareCommand('skip')).toBe('decline');
    expect(parseOwnerCareCommand('END')).toBe('end');
    expect(parseOwnerCareCommand('done')).toBe('end');
    expect(parseOwnerCareCommand('Hello, I can help with that')).toBe('none');
    expect(parseOwnerCareCommand('')).toBe('none');
  });

  it('formats pending reasons and customer-care request messages', () => {
    const reason = formatOwnerPendingReason(1797328353943);
    expect(reason).toBe('owner_pending:1797328353943');
    expect(parseOwnerPendingReason(reason)).toBe(1797328353943);
    expect(parseOwnerPendingReason('owner_waiting:123')).toBeNull();
    const msg = formatOwnerCareRequest({
      businessName: 'Born2BBeautiful',
      clientLabel: 'Thabo',
      clientNumber: '27821234567',
      preview: 'Can I talk to the owner?',
    });
    expect(msg).toContain('New chat session opened for Born2BBeautiful');
    expect(msg).toContain('Thabo (27821234567)');
    expect(msg).toContain('Reply ACCEPT');
    expect(msg).toContain('DECLINE');
  });
});
