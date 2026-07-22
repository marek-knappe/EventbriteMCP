# Eventbrite MCP Server

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io) server for the [Eventbrite API](https://www.eventbrite.com/platform/api), giving AI assistants like Claude access to events, attendees, orders, ticket classes, and venues.

## Prerequisites

- Node.js 18+
- An Eventbrite account with API access
- Private token from [Eventbrite API Keys](https://www.eventbrite.com/account-settings/apps)

## Installation

### Claude Code Plugin (Recommended)

```bash
/plugin marketplace add marek-knappe/EventbriteMCP
/plugin install eventbrite-mcp@eventbrite-marketplace
```

Then add your API key to `~/.claude/settings.json`:

```json
{
  "env": {
    "EVENTBRITE_API_KEY": "your-private-token"
  }
}
```

**Restart Claude Code** for the changes to take effect.

### Manual Installation

```bash
git clone https://github.com/marek-knappe/EventbriteMCP.git
cd EventbriteMCP
npm install
npm run build
```

## Available Tools (23)

### Events (9 tools)

| Tool | Description |
|------|-------------|
| `list_events` | List events for your organization |
| `get_event` | Get details for a specific event |
| `create_event` | Create a new event |
| `update_event` | Update an existing event |
| `publish_event` | Publish a draft event |
| `unpublish_event` | Unpublish a live event |
| `cancel_event` | Cancel an event |
| `delete_event` | Delete a draft/canceled event |
| `list_events_by_venue` | List events at a specific venue |

### Attendees (3 tools)

| Tool | Description |
|------|-------------|
| `list_attendees_by_event` | List attendees for an event |
| `list_attendees_by_org` | List all attendees across your organization |
| `get_attendee` | Get details for a specific attendee |

### Orders (3 tools)

| Tool | Description |
|------|-------------|
| `get_order` | Get order details by order ID |
| `list_orders_by_event` | List orders for an event |
| `list_orders_by_org` | List orders across your organization |

### Ticket Classes (4 tools)

| Tool | Description |
|------|-------------|
| `list_ticket_classes` | List ticket classes for an event |
| `get_ticket_class` | Get details for a specific ticket class |
| `create_ticket_class` | Create a ticket class for an event |
| `update_ticket_class` | Update a ticket class |

### Venues (4 tools)

| Tool | Description |
|------|-------------|
| `list_venues` | List venues for your organization |
| `get_venue` | Get venue details |
| `create_venue` | Create a new venue |
| `update_venue` | Update an existing venue |

## Example Usage

- "List all my Eventbrite events"
- "Show attendees for event 123456"
- "Create a new event called 'Summer Party' on August 15th"
- "How many orders does event 123456 have?"
- "List all venues in my organization"

## Getting Your Eventbrite API Token

1. Log in to your [Eventbrite account](https://www.eventbrite.com)
2. Go to **Account Settings > Developer Links > API Keys**
3. Copy your **Private token**

## License

MIT
