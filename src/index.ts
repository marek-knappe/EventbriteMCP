import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_TOKEN = process.env.EVENTBRITE_API_KEY;

if (!API_TOKEN) {
  console.error("Missing required environment variable: EVENTBRITE_API_KEY");
  process.exit(1);
}

const BASE = "https://www.eventbriteapi.com/v3";
const HEADERS = {
  Authorization: `Bearer ${API_TOKEN}`,
  "Content-Type": "application/json",
  Accept: "application/json",
};

async function api(method: string, path: string, params?: Record<string, string>, body?: unknown): Promise<string> {
  const url = new URL(`${BASE}${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, v);
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: HEADERS,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    return JSON.stringify({ error: true, status: res.status, statusText: res.statusText, body: text });
  }

  if (res.status === 204) return JSON.stringify({ success: true });
  const data = await res.json();
  return JSON.stringify(data, null, 2);
}

async function getOrgId(): Promise<string> {
  const res = await fetch(`${BASE}/users/me/organizations/`, { headers: HEADERS });
  const data = await res.json() as { organizations: { id: string }[] };
  return data.organizations[0].id;
}

const server = new McpServer({ name: "eventbrite", version: "1.0.0" });

// ── Events ──

server.registerTool(
  "list_events",
  {
    description: "List events for your organization",
    inputSchema: z.object({
      status: z.string().optional().describe("Filter: draft, live, started, ended, completed, canceled"),
      page: z.string().optional().describe("Page number"),
      page_size: z.string().optional().describe("Results per page (default 50)"),
    }),
  },
  async ({ status, page, page_size }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/events/`, { status: status ?? "", page: page ?? "", page_size: page_size ?? "" }) }] };
  }
);

server.registerTool(
  "get_event",
  {
    description: "Get details for a specific event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/`) }],
  })
);

server.registerTool(
  "create_event",
  {
    description: "Create a new event. Requires event.name.html, event.start.utc, event.start.timezone, event.end.utc, event.end.timezone, event.currency",
    inputSchema: z.object({
      name: z.string().describe("Event name"),
      start_utc: z.string().describe("Start datetime in UTC (e.g. 2025-09-06T08:30:00Z)"),
      end_utc: z.string().describe("End datetime in UTC (e.g. 2025-09-06T13:30:00Z)"),
      timezone: z.string().describe("Timezone (e.g. Australia/Brisbane)"),
      currency: z.string().optional().describe("Currency code (default: AUD)"),
      description: z.string().optional().describe("Event description (HTML)"),
      venue_id: z.string().optional().describe("Venue ID"),
    }),
  },
  async ({ name, start_utc, end_utc, timezone, currency, description, venue_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", "/events/", undefined, {
      event: {
        name: { html: name },
        start: { utc: start_utc, timezone },
        end: { utc: end_utc, timezone },
        currency: currency ?? "AUD",
        ...(description ? { description: { html: description } } : {}),
        ...(venue_id ? { venue_id } : {}),
      },
    }) }],
  })
);

server.registerTool(
  "update_event",
  {
    description: "Update an existing event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      name: z.string().optional().describe("New event name"),
      start_utc: z.string().optional().describe("New start datetime UTC"),
      end_utc: z.string().optional().describe("New end datetime UTC"),
      timezone: z.string().optional().describe("Timezone"),
      description: z.string().optional().describe("New description (HTML)"),
      venue_id: z.string().optional().describe("New venue ID"),
    }),
  },
  async ({ event_id, name, start_utc, end_utc, timezone, description, venue_id }) => {
    const event: Record<string, unknown> = {};
    if (name) event.name = { html: name };
    if (start_utc && timezone) event.start = { utc: start_utc, timezone };
    if (end_utc && timezone) event.end = { utc: end_utc, timezone };
    if (description) event.description = { html: description };
    if (venue_id) event.venue_id = venue_id;
    return { content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/`, undefined, { event }) }] };
  }
);

server.registerTool(
  "publish_event",
  {
    description: "Publish a draft event to make it live",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/publish/`) }],
  })
);

server.registerTool(
  "unpublish_event",
  {
    description: "Unpublish a live event back to draft",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/unpublish/`) }],
  })
);

server.registerTool(
  "cancel_event",
  {
    description: "Cancel an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/cancel/`) }],
  })
);

server.registerTool(
  "delete_event",
  {
    description: "Delete an event (must be draft or canceled)",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("DELETE", `/events/${encodeURIComponent(event_id)}/`) }],
  })
);

server.registerTool(
  "list_events_by_venue",
  {
    description: "List events at a specific venue",
    inputSchema: z.object({
      venue_id: z.string().describe("Venue ID"),
      status: z.string().optional().describe("Filter by status"),
    }),
  },
  async ({ venue_id, status }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/venues/${encodeURIComponent(venue_id)}/events/`, { status: status ?? "" }) }],
  })
);

// ── Attendees ──

server.registerTool(
  "list_attendees_by_event",
  {
    description: "List attendees for an event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      status: z.string().optional().describe("Filter: attending, not_attending, unpaid"),
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ event_id, status, page }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/attendees/`, { status: status ?? "", page: page ?? "" }) }],
  })
);

server.registerTool(
  "list_attendees_by_org",
  {
    description: "List all attendees across your organization",
    inputSchema: z.object({
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ page }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/attendees/`, { page: page ?? "" }) }] };
  }
);

server.registerTool(
  "get_attendee",
  {
    description: "Get details for a specific attendee",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      attendee_id: z.string().describe("Attendee ID"),
    }),
  },
  async ({ event_id, attendee_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/attendees/${encodeURIComponent(attendee_id)}/`) }],
  })
);

// ── Orders ──

server.registerTool(
  "get_order",
  {
    description: "Get order details by order ID",
    inputSchema: z.object({ order_id: z.string().describe("Order ID") }),
  },
  async ({ order_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/orders/${encodeURIComponent(order_id)}/`) }],
  })
);

server.registerTool(
  "list_orders_by_event",
  {
    description: "List orders for an event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      status: z.string().optional().describe("Filter: active, inactive, both, refunded"),
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ event_id, status, page }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/orders/`, { status: status ?? "", page: page ?? "" }) }],
  })
);

server.registerTool(
  "list_orders_by_org",
  {
    description: "List orders across your organization",
    inputSchema: z.object({
      status: z.string().optional().describe("Filter: active, inactive, both, refunded"),
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ status, page }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/orders/`, { status: status ?? "", page: page ?? "" }) }] };
  }
);

// ── Ticket Classes ──

server.registerTool(
  "list_ticket_classes",
  {
    description: "List ticket classes for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/ticket_classes/`) }],
  })
);

server.registerTool(
  "get_ticket_class",
  {
    description: "Get details for a specific ticket class",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      ticket_class_id: z.string().describe("Ticket class ID"),
    }),
  },
  async ({ event_id, ticket_class_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/ticket_classes/${encodeURIComponent(ticket_class_id)}/`) }],
  })
);

server.registerTool(
  "create_ticket_class",
  {
    description: "Create a ticket class for an event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      name: z.string().describe("Ticket name"),
      quantity_total: z.number().describe("Total quantity available"),
      free: z.boolean().optional().describe("Is this a free ticket?"),
      cost: z.string().optional().describe("Price in minor units with currency (e.g. 'USD,1000' for $10.00)"),
      donation: z.boolean().optional().describe("Is this a donation ticket?"),
    }),
  },
  async ({ event_id, name, quantity_total, free, cost, donation }) => {
    const ticket_class: Record<string, unknown> = { name, quantity_total };
    if (free !== undefined) ticket_class.free = free;
    if (donation !== undefined) ticket_class.donation = donation;
    if (cost) {
      const [currency, value] = cost.split(",");
      ticket_class.cost = { currency, value: parseInt(value) };
    }
    return { content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/ticket_classes/`, undefined, { ticket_class }) }] };
  }
);

server.registerTool(
  "update_ticket_class",
  {
    description: "Update a ticket class",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      ticket_class_id: z.string().describe("Ticket class ID"),
      name: z.string().optional().describe("New name"),
      quantity_total: z.number().optional().describe("New total quantity"),
    }),
  },
  async ({ event_id, ticket_class_id, name, quantity_total }) => {
    const ticket_class: Record<string, unknown> = {};
    if (name) ticket_class.name = name;
    if (quantity_total !== undefined) ticket_class.quantity_total = quantity_total;
    return { content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/ticket_classes/${encodeURIComponent(ticket_class_id)}/`, undefined, { ticket_class }) }] };
  }
);

// ── Venues ──

server.registerTool(
  "list_venues",
  {
    description: "List venues for your organization",
    inputSchema: z.object({
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ page }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/venues/`, { page: page ?? "" }) }] };
  }
);

server.registerTool(
  "get_venue",
  {
    description: "Get venue details",
    inputSchema: z.object({ venue_id: z.string().describe("Venue ID") }),
  },
  async ({ venue_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/venues/${encodeURIComponent(venue_id)}/`) }],
  })
);

server.registerTool(
  "create_venue",
  {
    description: "Create a new venue",
    inputSchema: z.object({
      name: z.string().describe("Venue name"),
      address_1: z.string().optional().describe("Street address"),
      city: z.string().optional().describe("City"),
      region: z.string().optional().describe("State/region"),
      postal_code: z.string().optional().describe("Postal/ZIP code"),
      country: z.string().optional().describe("Country code (e.g. AU, US)"),
    }),
  },
  async ({ name, address_1, city, region, postal_code, country }) => {
    const orgId = await getOrgId();
    const venue: Record<string, unknown> = { name };
    const address: Record<string, string> = {};
    if (address_1) address.address_1 = address_1;
    if (city) address.city = city;
    if (region) address.region = region;
    if (postal_code) address.postal_code = postal_code;
    if (country) address.country = country;
    if (Object.keys(address).length > 0) venue.address = address;
    return { content: [{ type: "text" as const, text: await api("POST", `/organizations/${orgId}/venues/`, undefined, { venue }) }] };
  }
);

server.registerTool(
  "update_venue",
  {
    description: "Update an existing venue",
    inputSchema: z.object({
      venue_id: z.string().describe("Venue ID"),
      name: z.string().optional().describe("New venue name"),
      address_1: z.string().optional().describe("New street address"),
      city: z.string().optional().describe("New city"),
      region: z.string().optional().describe("New state/region"),
      postal_code: z.string().optional().describe("New postal/ZIP code"),
      country: z.string().optional().describe("New country code"),
    }),
  },
  async ({ venue_id, name, address_1, city, region, postal_code, country }) => {
    const venue: Record<string, unknown> = {};
    if (name) venue.name = name;
    const address: Record<string, string> = {};
    if (address_1) address.address_1 = address_1;
    if (city) address.city = city;
    if (region) address.region = region;
    if (postal_code) address.postal_code = postal_code;
    if (country) address.country = country;
    if (Object.keys(address).length > 0) venue.address = address;
    return { content: [{ type: "text" as const, text: await api("POST", `/venues/${encodeURIComponent(venue_id)}/`, undefined, { venue }) }] };
  }
);

// ── Start Server ──

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
