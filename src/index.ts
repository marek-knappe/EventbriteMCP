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

// ── Users ──

server.registerTool(
  "get_me",
  {
    description: "Get your own Eventbrite user account info",
    inputSchema: z.object({}),
  },
  async () => ({
    content: [{ type: "text" as const, text: await api("GET", "/users/me/") }],
  })
);

server.registerTool(
  "get_user",
  {
    description: "Get a user account by ID",
    inputSchema: z.object({ user_id: z.string().describe("User ID") }),
  },
  async ({ user_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/users/${encodeURIComponent(user_id)}/`) }],
  })
);

// ── Organizations ──

server.registerTool(
  "list_my_organizations",
  {
    description: "List your organizations",
    inputSchema: z.object({}),
  },
  async () => ({
    content: [{ type: "text" as const, text: await api("GET", "/users/me/organizations/") }],
  })
);

server.registerTool(
  "list_org_members",
  {
    description: "List members of your organization",
    inputSchema: z.object({ page: z.string().optional().describe("Page number") }),
  },
  async ({ page }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/members/`, { page: page ?? "" }) }] };
  }
);

server.registerTool(
  "list_org_roles",
  {
    description: "List roles for your organization",
    inputSchema: z.object({}),
  },
  async () => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/roles/`) }] };
  }
);

// ── Event Series ──

server.registerTool(
  "get_event_series",
  {
    description: "Get event series details",
    inputSchema: z.object({ series_id: z.string().describe("Series ID") }),
  },
  async ({ series_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/series/${encodeURIComponent(series_id)}/`) }],
  })
);

server.registerTool(
  "list_events_by_series",
  {
    description: "List events in a series",
    inputSchema: z.object({
      series_id: z.string().describe("Series ID"),
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ series_id, page }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/series/${encodeURIComponent(series_id)}/events/`, { page: page ?? "" }) }],
  })
);

// ── Event Description ──

server.registerTool(
  "get_event_description",
  {
    description: "Get full HTML description for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/description/`) }],
  })
);

// ── Copy Event ──

server.registerTool(
  "copy_event",
  {
    description: "Copy/duplicate an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID to copy") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/copy/`) }],
  })
);

// ── Structured Content ──

server.registerTool(
  "get_structured_content_published",
  {
    description: "Get the latest published structured content for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/structured_content/`) }],
  })
);

server.registerTool(
  "get_structured_content_draft",
  {
    description: "Get the latest working/draft version of structured content for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/structured_content/?purpose=listing`) }],
  })
);

// ── Display Settings ──

server.registerTool(
  "get_display_settings",
  {
    description: "Get display settings for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/display_settings/`) }],
  })
);

server.registerTool(
  "update_display_settings",
  {
    description: "Update display settings for an event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      show_remaining: z.boolean().optional().describe("Show remaining tickets count"),
      show_map: z.boolean().optional().describe("Show venue map"),
    }),
  },
  async ({ event_id, show_remaining, show_map }) => {
    const display_settings: Record<string, unknown> = {};
    if (show_remaining !== undefined) display_settings.show_remaining = show_remaining;
    if (show_map !== undefined) display_settings.show_map = show_map;
    return { content: [{ type: "text" as const, text: await api("POST", `/events/${encodeURIComponent(event_id)}/display_settings/`, undefined, { display_settings }) }] };
  }
);

// ── Ticket Buyer Settings ──

server.registerTool(
  "get_ticket_buyer_settings",
  {
    description: "Get ticket buyer settings for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/ticket_buyer_settings/`) }],
  })
);

// ── Text Overrides ──

server.registerTool(
  "get_text_overrides",
  {
    description: "Get text overrides for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/text_overrides/`) }],
  })
);

// ── Categories ──

server.registerTool(
  "list_categories",
  {
    description: "List all event categories",
    inputSchema: z.object({}),
  },
  async () => ({
    content: [{ type: "text" as const, text: await api("GET", "/categories/") }],
  })
);

server.registerTool(
  "get_category",
  {
    description: "Get a category by ID",
    inputSchema: z.object({ category_id: z.string().describe("Category ID") }),
  },
  async ({ category_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/categories/${encodeURIComponent(category_id)}/`) }],
  })
);

server.registerTool(
  "list_subcategories",
  {
    description: "List all event subcategories",
    inputSchema: z.object({}),
  },
  async () => ({
    content: [{ type: "text" as const, text: await api("GET", "/subcategories/") }],
  })
);

server.registerTool(
  "get_subcategory",
  {
    description: "Get a subcategory by ID",
    inputSchema: z.object({ subcategory_id: z.string().describe("Subcategory ID") }),
  },
  async ({ subcategory_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/subcategories/${encodeURIComponent(subcategory_id)}/`) }],
  })
);

// ── Formats ──

server.registerTool(
  "list_formats",
  {
    description: "List all event formats (e.g. conference, seminar, concert)",
    inputSchema: z.object({}),
  },
  async () => ({
    content: [{ type: "text" as const, text: await api("GET", "/formats/") }],
  })
);

server.registerTool(
  "get_format",
  {
    description: "Get an event format by ID",
    inputSchema: z.object({ format_id: z.string().describe("Format ID") }),
  },
  async ({ format_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/formats/${encodeURIComponent(format_id)}/`) }],
  })
);

// ── Discounts ──

server.registerTool(
  "list_discounts",
  {
    description: "Search discounts for your organization",
    inputSchema: z.object({
      page: z.string().optional().describe("Page number"),
      code: z.string().optional().describe("Filter by discount code"),
    }),
  },
  async ({ page, code }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/discounts/`, { page: page ?? "", code: code ?? "" }) }] };
  }
);

server.registerTool(
  "get_discount",
  {
    description: "Get a discount by ID",
    inputSchema: z.object({ discount_id: z.string().describe("Discount ID") }),
  },
  async ({ discount_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/discounts/${encodeURIComponent(discount_id)}/`) }],
  })
);

server.registerTool(
  "create_discount",
  {
    description: "Create a discount code",
    inputSchema: z.object({
      code: z.string().describe("Discount code"),
      type: z.string().describe("Type: coded, public, hold, access"),
      amount_off: z.string().optional().describe("Amount off in minor units with currency (e.g. 'USD,500' for $5)"),
      percent_off: z.string().optional().describe("Percentage off (e.g. '20' for 20%)"),
      event_id: z.string().optional().describe("Limit to specific event"),
      quantity_available: z.number().optional().describe("Number of uses available"),
    }),
  },
  async ({ code, type, amount_off, percent_off, event_id, quantity_available }) => {
    const discount: Record<string, unknown> = { code, type };
    if (percent_off) discount.percent_off = percent_off;
    if (amount_off) {
      const [currency, value] = amount_off.split(",");
      discount.amount_off = { currency, value: parseInt(value) };
    }
    if (event_id) discount.event_id = event_id;
    if (quantity_available !== undefined) discount.quantity_available = quantity_available;
    return { content: [{ type: "text" as const, text: await api("POST", "/discounts/", undefined, { discount }) }] };
  }
);

server.registerTool(
  "update_discount",
  {
    description: "Update a discount",
    inputSchema: z.object({
      discount_id: z.string().describe("Discount ID"),
      code: z.string().optional().describe("New code"),
      percent_off: z.string().optional().describe("New percentage off"),
      quantity_available: z.number().optional().describe("New quantity available"),
    }),
  },
  async ({ discount_id, code, percent_off, quantity_available }) => {
    const discount: Record<string, unknown> = {};
    if (code) discount.code = code;
    if (percent_off) discount.percent_off = percent_off;
    if (quantity_available !== undefined) discount.quantity_available = quantity_available;
    return { content: [{ type: "text" as const, text: await api("POST", `/discounts/${encodeURIComponent(discount_id)}/`, undefined, { discount }) }] };
  }
);

server.registerTool(
  "delete_discount",
  {
    description: "Delete a discount",
    inputSchema: z.object({ discount_id: z.string().describe("Discount ID") }),
  },
  async ({ discount_id }) => ({
    content: [{ type: "text" as const, text: await api("DELETE", `/discounts/${encodeURIComponent(discount_id)}/`) }],
  })
);

// ── Questions (Default) ──

server.registerTool(
  "list_default_questions",
  {
    description: "List default questions for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/questions/`) }],
  })
);

server.registerTool(
  "get_default_question",
  {
    description: "Get a default question by ID",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      question_id: z.string().describe("Question ID"),
    }),
  },
  async ({ event_id, question_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/questions/${encodeURIComponent(question_id)}/`) }],
  })
);

// ── Questions (Custom) ──

server.registerTool(
  "list_custom_questions",
  {
    description: "List custom questions for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/canned_questions/`) }],
  })
);

server.registerTool(
  "get_custom_question",
  {
    description: "Get a custom question by ID",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      question_id: z.string().describe("Question ID"),
    }),
  },
  async ({ event_id, question_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/canned_questions/${encodeURIComponent(question_id)}/`) }],
  })
);

// ── Ticket Groups ──

server.registerTool(
  "list_ticket_groups",
  {
    description: "List ticket groups for your organization",
    inputSchema: z.object({ page: z.string().optional().describe("Page number") }),
  },
  async ({ page }) => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/ticket_groups/`, { page: page ?? "" }) }] };
  }
);

server.registerTool(
  "get_ticket_group",
  {
    description: "Get a ticket group by ID",
    inputSchema: z.object({ ticket_group_id: z.string().describe("Ticket group ID") }),
  },
  async ({ ticket_group_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/ticket_groups/${encodeURIComponent(ticket_group_id)}/`) }],
  })
);

server.registerTool(
  "create_ticket_group",
  {
    description: "Create a ticket group",
    inputSchema: z.object({
      name: z.string().describe("Ticket group name"),
      event_id: z.string().describe("Event ID"),
    }),
  },
  async ({ name, event_id }) => ({
    content: [{ type: "text" as const, text: await api("POST", "/ticket_groups/", undefined, { ticket_group: { name, event_id } }) }],
  })
);

server.registerTool(
  "delete_ticket_group",
  {
    description: "Delete a ticket group",
    inputSchema: z.object({ ticket_group_id: z.string().describe("Ticket group ID") }),
  },
  async ({ ticket_group_id }) => ({
    content: [{ type: "text" as const, text: await api("DELETE", `/ticket_groups/${encodeURIComponent(ticket_group_id)}/`) }],
  })
);

// ── Inventory Tiers ──

server.registerTool(
  "list_inventory_tiers",
  {
    description: "List inventory tiers for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/inventory_tiers/`) }],
  })
);

server.registerTool(
  "get_inventory_tier",
  {
    description: "Get an inventory tier by ID",
    inputSchema: z.object({ inventory_tier_id: z.string().describe("Inventory tier ID") }),
  },
  async ({ inventory_tier_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/inventory_tiers/${encodeURIComponent(inventory_tier_id)}/`) }],
  })
);

server.registerTool(
  "delete_inventory_tier",
  {
    description: "Delete an inventory tier",
    inputSchema: z.object({ inventory_tier_id: z.string().describe("Inventory tier ID") }),
  },
  async ({ inventory_tier_id }) => ({
    content: [{ type: "text" as const, text: await api("DELETE", `/inventory_tiers/${encodeURIComponent(inventory_tier_id)}/`) }],
  })
);

// ── Capacity Tiers ──

server.registerTool(
  "get_capacity_tier",
  {
    description: "Get a capacity tier for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/capacity_tier/`) }],
  })
);

// ── Teams ──

server.registerTool(
  "list_event_teams",
  {
    description: "List teams for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/teams/`) }],
  })
);

server.registerTool(
  "get_team",
  {
    description: "Get team details",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      team_id: z.string().describe("Team ID"),
    }),
  },
  async ({ event_id, team_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/teams/${encodeURIComponent(team_id)}/`) }],
  })
);

server.registerTool(
  "list_team_attendees",
  {
    description: "List attendees for a team",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      team_id: z.string().describe("Team ID"),
    }),
  },
  async ({ event_id, team_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/teams/${encodeURIComponent(team_id)}/attendees/`) }],
  })
);

// ── Reports ──

server.registerTool(
  "get_sales_report",
  {
    description: "Get sales report for an event",
    inputSchema: z.object({
      event_id: z.string().describe("Event ID"),
      date_facet: z.string().optional().describe("Group by: day, event, summary"),
    }),
  },
  async ({ event_id, date_facet }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/reports/sales/`, { event_ids: event_id, date_facet: date_facet ?? "" }) }],
  })
);

server.registerTool(
  "get_attendee_report",
  {
    description: "Get attendee report for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/reports/attendees/`, { event_ids: event_id }) }],
  })
);

// ── Media ──

server.registerTool(
  "get_media",
  {
    description: "Get media details by ID",
    inputSchema: z.object({ media_id: z.string().describe("Media ID") }),
  },
  async ({ media_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/media/${encodeURIComponent(media_id)}/`) }],
  })
);

// ── Webhooks ──

server.registerTool(
  "list_webhooks",
  {
    description: "List webhooks for your organization",
    inputSchema: z.object({}),
  },
  async () => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/webhooks/`) }] };
  }
);

server.registerTool(
  "create_webhook",
  {
    description: "Create a webhook for your organization",
    inputSchema: z.object({
      endpoint_url: z.string().describe("URL to receive webhook events"),
      actions: z.string().describe("Comma-separated actions (e.g. 'order.placed,event.published')"),
      event_id: z.string().optional().describe("Limit to specific event"),
    }),
  },
  async ({ endpoint_url, actions, event_id }) => {
    const orgId = await getOrgId();
    const body: Record<string, unknown> = { endpoint_url, actions };
    if (event_id) body.event_id = event_id;
    return { content: [{ type: "text" as const, text: await api("POST", `/organizations/${orgId}/webhooks/`, undefined, body) }] };
  }
);

server.registerTool(
  "delete_webhook",
  {
    description: "Delete a webhook",
    inputSchema: z.object({ webhook_id: z.string().describe("Webhook ID") }),
  },
  async ({ webhook_id }) => ({
    content: [{ type: "text" as const, text: await api("DELETE", `/webhooks/${encodeURIComponent(webhook_id)}/`) }],
  })
);

// ── Seat Maps ──

server.registerTool(
  "list_seat_maps",
  {
    description: "List seat maps for your organization",
    inputSchema: z.object({}),
  },
  async () => {
    const orgId = await getOrgId();
    return { content: [{ type: "text" as const, text: await api("GET", `/organizations/${orgId}/seat_maps/`) }] };
  }
);

// ── Orders by User ──

server.registerTool(
  "list_orders_by_user",
  {
    description: "List orders for a specific user",
    inputSchema: z.object({
      user_id: z.string().describe("User ID"),
      page: z.string().optional().describe("Page number"),
    }),
  },
  async ({ user_id, page }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/users/${encodeURIComponent(user_id)}/orders/`, { page: page ?? "" }) }],
  })
);

// ── Balance ──

server.registerTool(
  "get_balance",
  {
    description: "Get remaining balance for an event",
    inputSchema: z.object({ event_id: z.string().describe("Event ID") }),
  },
  async ({ event_id }) => ({
    content: [{ type: "text" as const, text: await api("GET", `/events/${encodeURIComponent(event_id)}/payout_summary/`) }],
  })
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
