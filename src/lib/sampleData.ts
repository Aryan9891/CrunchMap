import type { AssessmentItem, ScheduleSettings } from "./types";

export const SAMPLE_LABEL = "Fictional B.Tech CSE Sem 6 — Demo Schedule";

export const SAMPLE_SETTINGS: ScheduleSettings = {
  defaultPrepDays: 3,
  crunchLimitHours: 6,
  holidays: ["2027-02-14", "2027-02-21"],
  maxChanges: 3,
};

/**
 * Fictional sample semester for a 3rd-year B.Tech CSE class.
 * Includes fixed mid-sem exams and movable lab/assignment deadlines
 * clustered around Feb 15–19 to demonstrate crunch detection.
 */
export const SAMPLE_ITEMS: AssessmentItem[] = [
  {
    id: "os-lab-2",
    title: "OS Process Scheduler Lab",
    course: "CS301 Operating Systems",
    date: "2027-02-12",
    effortHours: 6,
    weight: 3,
    movable: true,
    minDate: "2027-02-09",
    maxDate: "2027-02-20",
    kind: "deadline",
  },
  {
    id: "dbms-midsem",
    title: "DBMS Mid-Sem Exam",
    course: "CS302 Database Systems",
    date: "2027-02-16",
    effortHours: 9,
    weight: 5,
    movable: false,
    kind: "exam",
  },
  {
    id: "cn-assignment",
    title: "Socket Programming Assignment",
    course: "CS303 Computer Networks",
    date: "2027-02-16",
    effortHours: 6,
    weight: 2,
    movable: true,
    minDate: "2027-02-11",
    maxDate: "2027-02-24",
    kind: "deadline",
  },
  {
    id: "os-midsem",
    title: "OS Mid-Sem Exam",
    course: "CS301 Operating Systems",
    date: "2027-02-18",
    effortHours: 9,
    weight: 5,
    movable: false,
    kind: "exam",
  },
  {
    id: "se-srs-doc",
    title: "Software Engg SRS Draft",
    course: "CS304 Software Engineering",
    date: "2027-02-17",
    effortHours: 6,
    weight: 2,
    movable: true,
    minDate: "2027-02-12",
    maxDate: "2027-02-25",
    kind: "deadline",
  },
  {
    id: "ml-mini-project",
    title: "ML Regression Checkpoint",
    course: "CS305 Machine Learning",
    date: "2027-02-18",
    effortHours: 6,
    weight: 3,
    movable: true,
    minDate: "2027-02-13",
    maxDate: "2027-02-26",
    kind: "deadline",
  },
  {
    id: "dbms-er-lab",
    title: "SQL Query Tuning Lab",
    course: "CS302 Database Systems",
    date: "2027-02-23",
    effortHours: 4.5,
    weight: 2,
    movable: true,
    minDate: "2027-02-19",
    maxDate: "2027-02-27",
    kind: "deadline",
  },
];
