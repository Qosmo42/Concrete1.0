interface VerificationEmailTemplateProps {
    name: string;
    verificationUrl: string;
}

interface PasswordResetEmailTemplateProps {
    name: string;
    resetUrl: string;
}

interface WelcomeEmailTemplateProps {
    name: string;
}

interface NotificationEmailTemplateProps {
    name: string;
    title: string;
    message: string;
}

interface AccountCreateEmailTemplateProps {
    name: string;
    email: string;
    role: string;
    title: string;
    message: string;
    password: string;
}

interface ClassCreateEmailTemplateProps {
    class_name: string;
    class_data: {
        schedule: {
            day: number;
            startTime: string;
            endTime: string;
        }[];
        continue: boolean;
    };
    email: string;
    title: string;
    message: string;
}

const escapeHtml = (value: string): string => {
    return String(value).replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[character];
    });
};

const emailLayout = (
    title: string,
    content: string,
): string => {
    const projectName = escapeHtml(
        process.env.PROJECT_NAME || "Student Project Development Portal"
    );

    const frontendUrl = process.env.FRONTEND_URL || "#";

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
    <title>${escapeHtml(title)}</title>
</head>

<body style="
    margin: 0;
    padding: 0;
    background-color: #f3f5f9;
    font-family: Arial, Helvetica, sans-serif;
    color: #202938;
">
    <table
        width="100%"
        cellpadding="0"
        cellspacing="0"
        border="0"
        role="presentation"
        style="background-color: #f3f5f9; padding: 35px 12px;"
    >
        <tr>
            <td align="center">

                <table
                    width="100%"
                    cellpadding="0"
                    cellspacing="0"
                    border="0"
                    role="presentation"
                    style="
                        max-width: 620px;
                        background-color: #ffffff;
                        border-radius: 12px;
                        overflow: hidden;
                        border: 1px solid #e7eaf0;
                    "
                >

                    <tr>
                        <td style="
                            padding: 30px 35px;
                            background-color: #172554;
                            border-bottom: 4px solid #3b82f6;
                        ">
                            <p style="
                                margin: 0;
                                color: #bfdbfe;
                                font-size: 11px;
                                font-weight: bold;
                                letter-spacing: 2px;
                                text-transform: uppercase;
                            ">
                                STUDENT PROJECT DEVELOPMENT
                            </p>

                            <h1 style="
                                margin: 10px 0 0;
                                color: #ffffff;
                                font-size: 25px;
                                font-weight: 700;
                                line-height: 1.4;
                            ">
                                ${projectName}
                            </h1>

                            <p style="
                                margin: 8px 0 0;
                                color: #cbd5e1;
                                font-size: 13px;
                                line-height: 1.6;
                            ">
                                Discover opportunities. Develop projects. Build your future.
                            </p>
                        </td>
                    </tr>

                    <tr>
                        <td style="
                            padding: 38px 35px;
                            font-size: 15px;
                            line-height: 1.8;
                            color: #475569;
                        ">
                            ${content}
                        </td>
                    </tr>

                    <tr>
                        <td style="
                            padding: 25px 35px;
                            background-color: #f8fafc;
                            border-top: 1px solid #e7eaf0;
                        ">
                            <p style="
                                margin: 0;
                                color: #334155;
                                font-size: 13px;
                                font-weight: bold;
                            ">
                                ${projectName}
                            </p>

                            <p style="
                                margin: 7px 0 0;
                                color: #64748b;
                                font-size: 12px;
                                line-height: 1.7;
                            ">
                                A platform connecting students with project development opportunities.
                            </p>

                            <p style="
                                margin: 15px 0 0;
                                color: #94a3b8;
                                font-size: 11px;
                                line-height: 1.6;
                            ">
                                This is an automated email. Please do not reply to this message.
                            </p>

                            <p style="
                                margin: 8px 0 0;
                                color: #94a3b8;
                                font-size: 11px;
                            ">
                                &copy; ${new Date().getFullYear()} ${projectName}. All rights reserved.
                            </p>
                        </td>
                    </tr>

                </table>

            </td>
        </tr>
    </table>
</body>
</html>
`;
};

const emailButton = (
    url: string,
    label: string,
): string => {
    return `
        <div style="text-align: center; margin: 30px 0;">
            <a
                href="${escapeHtml(url)}"
                target="_blank"
                style="
                    display: inline-block;
                    padding: 14px 30px;
                    background-color: #2563eb;
                    color: #ffffff;
                    text-decoration: none;
                    border-radius: 7px;
                    font-size: 14px;
                    font-weight: bold;
                "
            >
                ${escapeHtml(label)}
            </a>
        </div>
    `;
};

export const verificationEmailTemplate = ({
    name,
    verificationUrl,
}: VerificationEmailTemplateProps): string => {
    return emailLayout(
        "Verify Your Email Address",
        `
            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                Verify your email address
            </h2>

            <p>Hello ${escapeHtml(name)},</p>

            <p>
                Welcome to the Student Project Development Portal.
                We're excited to have you join our student development community.
            </p>

            <p>
                Before you get started, please verify your email address
                to activate your account and access the platform.
            </p>

            ${emailButton(verificationUrl, "Verify Email Address")}

            <div style="
                margin: 25px 0;
                padding: 16px 18px;
                background-color: #eff6ff;
                border-left: 4px solid #3b82f6;
                border-radius: 5px;
            ">
                <p style="
                    margin: 0;
                    color: #1e40af;
                    font-size: 13px;
                    font-weight: bold;
                ">
                    Important
                </p>

                <p style="
                    margin: 5px 0 0;
                    color: #475569;
                    font-size: 13px;
                ">
                    This verification link is valid for 15 minutes.
                    Please complete the verification before it expires.
                </p>
            </div>

            <p style="font-size: 13px; color: #64748b;">
                If the button does not work, copy and paste the verification
                link into your browser.
            </p>

            <p style="font-size: 13px; color: #64748b;">
                If you did not create this account, you can safely ignore this email.
            </p>
        `,
    );
};

export const passwordResetEmailTemplate = ({
    name,
    resetUrl,
}: PasswordResetEmailTemplateProps): string => {
    return emailLayout(
        "Password Reset Request",
        `
            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                Reset your password
            </h2>

            <p>Hello ${escapeHtml(name)},</p>

            <p>
                We received a request to reset the password associated
                with your account.
            </p>

            <p>
                Use the button below to create a new password and regain
                access to your project development workspace.
            </p>

            ${emailButton(resetUrl, "Reset My Password")}

            <div style="
                margin: 25px 0;
                padding: 16px 18px;
                background-color: #fff7ed;
                border-left: 4px solid #f59e0b;
                border-radius: 5px;
            ">
                <p style="
                    margin: 0;
                    color: #9a3412;
                    font-size: 13px;
                    font-weight: bold;
                ">
                    Security Notice
                </p>

                <p style="
                    margin: 5px 0 0;
                    color: #64748b;
                    font-size: 13px;
                ">
                    If you did not request a password reset, ignore this email.
                    Your existing password will remain unchanged.
                </p>
            </div>

            <p style="font-size: 13px; color: #64748b;">
                For your security, never share your password or reset link with anyone.
            </p>
        `,
    );
};

export const welcomeEmailTemplate = ({
    name,
}: WelcomeEmailTemplateProps): string => {
    return emailLayout(
        "Welcome to the Project Development Portal",
        `
            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                Welcome aboard, ${escapeHtml(name)}!
            </h2>

            <p>
                Your account has been successfully created.
                We're pleased to welcome you to our student project development community.
            </p>

            <p>
                Your next step is to explore the project development requests
                available on the platform.
            </p>

            <div style="
                margin: 25px 0;
                padding: 20px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
            ">
                <h3 style="
                    margin: 0 0 15px;
                    color: #172554;
                    font-size: 16px;
                ">
                    What can you do?
                </h3>

                <p style="margin: 8px 0; font-size: 14px;">
                    <strong style="color: #2563eb;">01.</strong>
                    Explore available project development requests.
                </p>

                <p style="margin: 8px 0; font-size: 14px;">
                    <strong style="color: #2563eb;">02.</strong>
                    Select a project that matches your interests and skills.
                </p>

                <p style="margin: 8px 0; font-size: 14px;">
                    <strong style="color: #2563eb;">03.</strong>
                    Continue with the development of your selected project.
                </p>
            </div>

            <p>
                Every project is an opportunity to strengthen your technical
                knowledge, gain practical experience, and develop real-world solutions.
            </p>

            ${emailButton(process.env.FRONTEND_URL || "#", "Explore the Platform")}

            <p style="font-size: 13px; color: #64748b;">
                We wish you success with your project development journey.
            </p>
        `,
    );
};

export const notificationEmailTemplate = ({
    name,
    title,
    message,
}: NotificationEmailTemplateProps): string => {
    return emailLayout(
        title,
        `
            <p style="
                margin: 0 0 8px;
                color: #2563eb;
                font-size: 11px;
                font-weight: bold;
                letter-spacing: 1.5px;
                text-transform: uppercase;
            ">
                ACCOUNT NOTIFICATION
            </p>

            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                ${escapeHtml(title)}
            </h2>

            <p>Hello ${escapeHtml(name)},</p>

            <div style="
                margin: 22px 0;
                padding: 20px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-left: 4px solid #2563eb;
                border-radius: 7px;
            ">
                <p style="
                    margin: 0;
                    color: #334155;
                    font-size: 14px;
                    line-height: 1.8;
                ">
                    ${escapeHtml(message)}
                </p>
            </div>

            <p>
                Please sign in to your account to review the latest updates
                and continue managing your project development activities.
            </p>

            ${emailButton(process.env.FRONTEND_URL || "#", "View Notification")}

            <p style="font-size: 13px; color: #64748b;">
                Thank you for being part of our student development community.
            </p>
        `,
    );
};

export const accountCreateEmailTemplate = ({
    name,
    email,
    role,
    title,
    message,
    password,
}: AccountCreateEmailTemplateProps): string => {
    return emailLayout(
        title,
        `
            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                ${escapeHtml(title)}
            </h2>

            <p>Hello ${escapeHtml(name)},</p>

            <p>
                ${escapeHtml(message)}
            </p>

            <p>
                Your account has been created successfully.
                You can use the account details below to access the platform.
            </p>

            <div style="
                margin: 25px 0;
                padding: 22px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
            ">
                <h3 style="
                    margin: 0 0 18px;
                    color: #172554;
                    font-size: 16px;
                ">
                    Account Information
                </h3>

                <p style="margin: 10px 0; font-size: 14px;">
                    <strong>Email Address</strong><br />
                    ${escapeHtml(email)}
                </p>

                <p style="margin: 10px 0; font-size: 14px;">
                    <strong>Account Role</strong><br />
                    ${escapeHtml(role)}
                </p>

                <p style="margin: 10px 0; font-size: 14px;">
                    <strong>Temporary Password</strong><br />
                    <span style="
                        display: inline-block;
                        margin-top: 5px;
                        padding: 8px 12px;
                        background-color: #e2e8f0;
                        border-radius: 5px;
                        color: #172554;
                        font-family: monospace;
                        word-break: break-all;
                    ">
                        ${escapeHtml(password)}
                    </span>
                </p>
            </div>

            <div style="
                margin: 20px 0;
                padding: 15px;
                background-color: #fff7ed;
                border-left: 4px solid #f59e0b;
                border-radius: 5px;
            ">
                <p style="
                    margin: 0;
                    color: #9a3412;
                    font-size: 13px;
                    font-weight: bold;
                ">
                    Security Recommendation
                </p>

                <p style="
                    margin: 5px 0 0;
                    color: #64748b;
                    font-size: 13px;
                ">
                    Sign in using your account credentials and change
                    your temporary password as soon as possible.
                </p>
            </div>

            ${emailButton(process.env.FRONTEND_URL || "#", "Access Your Account")}
        `,
    );
};

export const classesCreateEmailTemplate = ({
    class_name,
    class_data,
    email,
    title,
    message,
}: ClassCreateEmailTemplateProps): string => {
    const schedule = class_data.schedule || [];

    const days = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
    ];

    const scheduleHtml = schedule.map((item) => {
        const day = days[item.day] || "Unspecified";

        return `
            <tr>
                <td style="
                    padding: 12px;
                    border-bottom: 1px solid #e2e8f0;
                    color: #334155;
                    font-size: 13px;
                    font-weight: bold;
                ">
                    ${day}
                </td>

                <td style="
                    padding: 12px;
                    border-bottom: 1px solid #e2e8f0;
                    color: #475569;
                    font-size: 13px;
                ">
                    ${escapeHtml(item.startTime)} - ${escapeHtml(item.endTime)}
                </td>
            </tr>
        `;
    }).join("");

    return emailLayout(
        title,
        `
            <p style="
                margin: 0 0 8px;
                color: #2563eb;
                font-size: 11px;
                font-weight: bold;
                letter-spacing: 1.5px;
                text-transform: uppercase;
            ">
                ACADEMIC UPDATE
            </p>

            <h2 style="
                margin: 0 0 18px;
                color: #172554;
                font-size: 23px;
            ">
                ${escapeHtml(title)}
            </h2>

            <p>Hello,</p>

            <p>
                ${escapeHtml(message)}
            </p>

            <div style="
                margin: 25px 0;
                padding: 20px;
                background-color: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
            ">
                <p style="
                    margin: 0 0 6px;
                    color: #64748b;
                    font-size: 12px;
                    font-weight: bold;
                    text-transform: uppercase;
                ">
                    Class Information
                </p>

                <h3 style="
                    margin: 0 0 20px;
                    color: #172554;
                    font-size: 19px;
                ">
                    ${escapeHtml(class_name)}
                </h3>

                <p style="
                    margin: 0 0 12px;
                    color: #334155;
                    font-size: 14px;
                    font-weight: bold;
                ">
                    Class Schedule
                </p>

                <table
                    width="100%"
                    cellpadding="0"
                    cellspacing="0"
                    border="0"
                    role="presentation"
                    style="
                        border: 1px solid #e2e8f0;
                        background-color: #ffffff;
                        border-radius: 6px;
                    "
                >
                    <tr>
                        <td style="
                            padding: 11px 12px;
                            background-color: #eff6ff;
                            color: #1e40af;
                            font-size: 12px;
                            font-weight: bold;
                        ">
                            DAY
                        </td>

                        <td style="
                            padding: 11px 12px;
                            background-color: #eff6ff;
                            color: #1e40af;
                            font-size: 12px;
                            font-weight: bold;
                        ">
                            TIME
                        </td>
                    </tr>

                    ${scheduleHtml || `
                        <tr>
                            <td colspan="2" style="
                                padding: 15px;
                                color: #64748b;
                                font-size: 13px;
                            ">
                                No schedule information available.
                            </td>
                        </tr>
                    `}
                </table>

                <div style="
                    margin-top: 18px;
                    padding: 13px;
                    background-color: #eff6ff;
                    border-radius: 6px;
                ">
                    <p style="
                        margin: 0;
                        color: #1e40af;
                        font-size: 13px;
                    ">
                        <strong>Class Frequency:</strong>
                        ${class_data.continue ? "Weekly recurring class" : "One-time class"}
                    </p>
                </div>
            </div>

            <p style="font-size: 13px; color: #64748b;">
                Please sign in to your account to review your academic updates
                and relevant class information.
            </p>

            ${emailButton(process.env.FRONTEND_URL || "#", "Open Platform")}
        `,
    );
};