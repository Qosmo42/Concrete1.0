# WaruWenJo CRM - Patient Lead Lifecycle Diagrams

## Part 1: Current Patient Lead Flow (As-Is)

```mermaid
graph TD
    %% Define Styles
    classDef manual fill:#f9d0c4,stroke:#333,stroke-width:2px;
    classDef system fill:#d4e6f1,stroke:#333,stroke-width:2px;
    classDef external fill:#fcf3cf,stroke:#333,stroke-width:2px;
    
    A([Web Form / Portal]) --> B[New Inquiry / Discovery]
    class A external
    class B system

    B --> C{Agent Manual Contact}
    class C manual
    
    C -- Unreachable --> D[Stays in New / Lost]
    C -- Connected --> E[Appraisal Stage]
    class E system
    class D manual
    
    E --> F[Request Medical Docs via Email/WhatsApp]
    class F manual
    
    F --> G[Doctor/Hospital Manual Match]
    class G manual
    
    G --> H[Financial Proposal Stage]
    class H system
    
    H --> I{Patient Agrees to Quote?}
    I -- No --> J[Lost / Cold]
    I -- Yes --> K[Clinical Confirm / Video Call]
    class K system
    
    K --> L[Generate Payment Link]
    class L system
    
    L --> M{Payment Success?}
    M -- No --> N[Follow-up Pending]
    M -- Yes --> O([Converted to Medical Case])
    class O system
```

## Part 2: Proposed Multi-Stage Patient Lead Lifecycle (To-Be)

```mermaid
graph TD
    %% Define Styles
    classDef auto fill:#a9dfbf,stroke:#333,stroke-width:2px;
    classDef manual fill:#f9d0c4,stroke:#333,stroke-width:2px;
    classDef state fill:#ebdef0,stroke:#333,stroke-width:2px;

    L1([New Lead]) --> |Auto Routing| L2[Contact Attempted]
    class L1 state
    class L2 state
    
    L2 --> |SLA < 15m| A_Call[Agent Calls/WhatsApp]
    class A_Call manual
    
    A_Call -- No Answer --> B_Rule{Retries < 5?}
    B_Rule -- Yes --> |Auto Reminder| L2
    B_Rule -- No --> L10([Lost / Dropped])
    class L10 state
    
    A_Call -- Answers --> L3[Connected]
    class L3 state
    
    L3 --> |Send Magic Link| L4[Requirement Captured]
    class L4 state
    
    L4 --> |Auto Extract Docs| L5[Doctor Matched]
    class L5 state
    
    L5 --> |Send Options| L6[Financial Proposal]
    class L6 state
    
    L6 --> L7[Appointment Scheduled]
    class L7 state
    
    L7 --> |Video Consult Done| L8[Follow-up Pending]
    class L8 state
    
    L8 --> |Auto Payment Link Sent| P_Rule{Paid?}
    P_Rule -- Yes --> L9([Converted / Treatment Started])
    P_Rule -- No --> |Drip Campaign| L8
    class L9 state
```
