import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import { suggestionDecisionSchema, suggestionReplaySchema, suggestionSourceSchema } from '../../domain/ai-suggestion';
import { AppError } from '../../errors';
import { decideMinutesSuggestion, getMinutesSuggestion, listMinutesSuggestions, submitMinutes } from '../../services/ai-suggestion.service';
import type { ApiEnv } from '../context';
import { isUuid } from '../schemas';
import { validationHook } from '../validation';

function scope(c: Context<ApiEnv>) {
  const opportunityId = c.req.param('id');
  if (!opportunityId || !isUuid(opportunityId)) throw AppError.notFound('商机不存在');
  return { opportunityId, workspaceId: c.var.workspace.id, timeZone: c.var.workspace.timeZone, actorId: c.var.profile.id, role: c.var.workspaceRole };
}

function suggestionId(c: Context<ApiEnv>) {
  const value = c.req.param('suggestionId');
  if (!value || !isUuid(value)) throw AppError.notFound('纪要建议不存在');
  return value;
}

export const aiSuggestionsRouter = new Hono<ApiEnv>()
  .get('/', async (c) => c.json(await listMinutesSuggestions(c.var.db, scope(c))))
  .post('/', zValidator('json', suggestionSourceSchema, validationHook), async (c) => {
    const result = await submitMinutes(c.var.db, scope(c), c.req.valid('json'));
    return c.json(result, result.created ? 201 : 200);
  })
  .get('/:suggestionId', async (c) => c.json(await getMinutesSuggestion(c.var.db, scope(c), suggestionId(c))))
  .post('/:suggestionId/decision', zValidator('json', suggestionDecisionSchema, validationHook), async (c) =>
    c.json(await decideMinutesSuggestion(c.var.db, scope(c), suggestionId(c), c.req.valid('json'))),
  )
  .post('/:suggestionId/replay', zValidator('json', suggestionReplaySchema, validationHook), async (c) => {
    const { eventId, decision } = c.req.valid('json');
    return c.json(await decideMinutesSuggestion(c.var.db, scope(c), suggestionId(c), decision, eventId));
  });
