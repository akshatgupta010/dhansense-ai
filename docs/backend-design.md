## 1. Backend Overview

DhanSense-AI follows a local-first, stateless client-server
architecture designed to provide financial intelligence
while minimizing the transmission of sensitive user data.

The client is responsible for financial data persistence,
transaction management, financial calculations, CSV
processing, and rule-based financial analysis.

The backend acts as a secure integration layer between
the client application and external AI services.

### 1.1 Backend Responsibilities

- External AI service integration
- Speech-to-text processing orchestration
- AI intent classification
- Request and response validation
- API credential protection
- Rate limiting and usage control
- Centralized API error handling

### 1.2 Client Responsibilities

- Local financial data persistence
- Financial profile management
- Transaction management
- CSV parsing and normalization
- Deterministic financial calculations
- SpendGuard analysis
- MoneyRunway forecasting
- MoneyLeak detection
- Data backup and restoration

### 1.3 Architectural Principles

- Local-first data management
- Stateless backend architecture
- Separation of concerns
- Deterministic financial calculations
- Privacy by design
- Explicit user confirmation before data modifications
- Graceful degradation during external API failures