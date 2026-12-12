import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

export type AppointmentStatus = "BOOKED" | "CANCELLED";

export interface Appointment {
  appointment_id: string;
  carrier_id: string;
  reference: string | null;
  start: string;
  end: string;
  slots: number;
  door: 1 | 2 | null;
  status: AppointmentStatus;
  created_at: string;
}

export interface ScheduleSlot {
  start: string;
  end: string;
  booked: number;
  free: number;
}

export interface ApiError {
  statusCode: number;
  message: string;
}

export interface CreateAppointmentRequest {
  carrier_id: string;
  start: string;
  slots: number;
  reference?: string | null;
}

export interface AppointmentsQuery {
  date?: string;
  carrier_id?: string;
  status?: AppointmentStatus;
}

export interface AssistantAction {
  type: "BOOK" | "CANCEL";
  appointment_id?: string;
  carrier_id: string;
  start: string;
  end?: string;
  slots: number;
  reference?: string | null;
  door?: 1 | 2 | null;
  valid: boolean;
  reason?: string;
}

export interface AssistantResult {
  type?: "BOOK" | "CANCEL";
  appointment_id?: string;
  carrier_id?: string;
  start?: string;
  status: string;
  message?: string;
  reason?: string;
  error?: string;
}

export interface AssistantPlan {
  plan_id: string;
  prompt?: string;
  status: "PROPOSED" | "EXECUTED" | "FAILED" | "REJECTED" | string;
  actions: AssistantAction[];
  results?: AssistantResult[];
  created_at?: string;
  createdAt?: string;
}

interface Envelope<T> {
  data: T;
  statusCode: number;
  message: string;
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_BASE ?? "http://localhost:8080/api/v1",
});

export const api = createApi({
  reducerPath: "api",
  tagTypes: ["Schedule", "Appointment", "AssistantPlan"],
  baseQuery: async (args, apiInstance, extraOptions) => {
    const result = await rawBaseQuery(args, apiInstance, extraOptions);
    if (result.error) {
      const data = result.error.data as Partial<ApiError> | undefined;
      const statusCode =
        (typeof data?.statusCode === "number" && data.statusCode) ||
        (typeof result.error.status === "number" ? result.error.status : 0);
      const message =
        (typeof data?.message === "string" && data.message) ||
        `HTTP_${result.error.status}`;
      return { error: { status: statusCode, data: { statusCode, message } as ApiError } };
    }
    const envelope = result.data as Envelope<unknown>;
    // Unwrap the success envelope; tolerate bare payloads from proxies.
    return { data: envelope && typeof envelope === "object" && "data" in envelope ? envelope.data : result.data };
  },
  endpoints: (build) => ({
    getSchedule: build.query<ScheduleSlot[], string>({
      query: (date) => `/schedule?date=${encodeURIComponent(date)}`,
      providesTags: (_r, _a, date) => [{ type: "Schedule", id: date }],
    }),
    getAppointments: build.query<Appointment[], AppointmentsQuery>({
      query: ({ date, carrier_id, status }) => {
        const params = new URLSearchParams();
        if (date) params.set("date", date);
        if (carrier_id) params.set("carrier_id", carrier_id);
        if (status) params.set("status", status);
        const qs = params.toString();
        return `/appointments${qs ? `?${qs}` : ""}`;
      },
      providesTags: (result) =>
        result
          ? [
              { type: "Appointment" as const, id: "LIST" },
              ...result.map((a) => ({ type: "Appointment" as const, id: a.appointment_id })),
            ]
          : [{ type: "Appointment" as const, id: "LIST" }],
    }),
    getAppointment: build.query<Appointment, string>({
      query: (id) => `/appointments/${encodeURIComponent(id)}`,
      providesTags: (_r, _a, id) => [{ type: "Appointment", id }],
    }),
    createAppointment: build.mutation<Appointment, CreateAppointmentRequest>({
      query: (body) => ({ url: "/appointments", method: "POST", body }),
      invalidatesTags: ["Schedule", "Appointment"],
    }),
    cancelAppointment: build.mutation<Appointment, string>({
      query: (id) => ({ url: `/appointments/${encodeURIComponent(id)}/cancel`, method: "POST" }),
      invalidatesTags: (_r, _e, id) => ["Schedule", "Appointment", { type: "Appointment", id }],
    }),
    planAssistant: build.mutation<AssistantPlan, { prompt: string }>({
      query: (body) => ({ url: "/assistant/plan", method: "POST", body }),
      invalidatesTags: ["AssistantPlan"],
    }),
    executeAssistant: build.mutation<{ plan_id: string; status: string; results: AssistantResult[] }, { plan_id: string }>({
      query: (body) => ({ url: "/assistant/execute", method: "POST", body }),
      invalidatesTags: ["AssistantPlan", "Appointment", "Schedule"],
    }),
    rejectAssistant: build.mutation<AssistantPlan | { plan_id: string; status: string }, { plan_id: string }>({
      query: (body) => ({ url: "/assistant/reject", method: "POST", body }),
      invalidatesTags: ["AssistantPlan"],
    }),
    getAssistantPlans: build.query<AssistantPlan[], void>({
      query: () => "/assistant/plans",
      providesTags: [{ type: "AssistantPlan", id: "LIST" }],
    }),
  }),
});

export const {
  useGetScheduleQuery,
  useGetAppointmentsQuery,
  useGetAppointmentQuery,
  useCreateAppointmentMutation,
  useCancelAppointmentMutation,
  usePlanAssistantMutation,
  useExecuteAssistantMutation,
  useRejectAssistantMutation,
  useGetAssistantPlansQuery,
} = api;
