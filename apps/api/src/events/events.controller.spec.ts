
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';

describe('EventsController', () => {
  let controller: EventsController;

  const eventsServiceMock = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    controller = new EventsController(
      eventsServiceMock as unknown as EventsService,
    );
  });

  it('should create an event', async () => {
    const dto = {
      type: 'order.created',
      source: 'checkout',
      payload: {
        orderId: 'ORD-1003',
        amount: 300,
      },
    };

    const createdEvent = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0c',
      ...dto,
      status: 'PENDING',
    };

    eventsServiceMock.create.mockResolvedValue(createdEvent);

    const result = await controller.create(dto);

    expect(result).toEqual(createdEvent);
    expect(eventsServiceMock.create).toHaveBeenCalledWith(dto);
  });

  it('should return paginated events', async () => {
    const query = {
      page: 1,
      limit: 10,
    };

    const response = {
      data: [],
      meta: {
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
      },
    };

    eventsServiceMock.findAll.mockResolvedValue(response);

    const result = await controller.findAll(query);

    expect(result).toEqual(response);
    expect(eventsServiceMock.findAll).toHaveBeenCalledWith(query);
  });

  it('should return an event by ID', async () => {
    const id = '19995b3f-3a96-4d76-888d-9daf9b257d0a';

    const event = {
      id,
      type: 'order.created',
      source: 'checkout',
      status: 'PENDING',
    };

    eventsServiceMock.findOne.mockResolvedValue(event);

    const result = await controller.findOne(id);

    expect(result).toEqual(event);
    expect(eventsServiceMock.findOne).toHaveBeenCalledWith(id);
  });
});
