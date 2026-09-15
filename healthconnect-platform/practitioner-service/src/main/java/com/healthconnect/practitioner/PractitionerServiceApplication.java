package com.healthconnect.practitioner;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
public class PractitionerServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(PractitionerServiceApplication.class, args);
    }

    public interface PractitionerRepository extends JpaRepository<Practitioner, String> {
    }

    public interface SlotRepository extends JpaRepository<Slot, String> {
        List<Slot> findByPractitionerIdAndStartTimeAfterOrderByStartTime(String practitionerId, Instant after);

        Optional<Slot> findFirstByPractitionerIdAndStartTimeAfterOrderByStartTime(String practitionerId, Instant after);
    }

    @Bean
    @ConditionalOnProperty(name = "healthconnect.demo-data", havingValue = "true")
    ApplicationRunner seedPractitioners(PractitionerRepository practitioners, SlotRepository slots,
                                        @Value("${healthconnect.demo-timezone}") String tz) {
        return args -> {
            try {
                seed(practitioners, slots, tz);
            } catch (DataIntegrityViolationException e) {
                // another replica seeded first
            }
        };
    }

    private static void seed(PractitionerRepository practitioners, SlotRepository slots, String tz) {
        {
            if (practitioners.count() > 0) return;
            practitioners.save(profile("prc-meera", "Dr. Meera Iyer", "General Medicine", "MBBS, MD (Internal Medicine)",
                    "Focuses on preventive care, chronic condition follow-ups and everyday health concerns.", "English, Hindi, Tamil", 12));
            practitioners.save(profile("prc-james", "Dr. James Okafor", "Dermatology", "MD, Board Certified Dermatologist",
                    "Treats skin, hair and nail conditions with an emphasis on clear, practical treatment plans.", "English, Yoruba", 9));
            practitioners.save(profile("prc-sofia", "Dr. Sofia Lindqvist", "Pediatrics", "MD, Pediatric Specialist",
                    "Supports families with child wellness visits, development questions and common childhood illnesses.", "English, Swedish", 15));

            ZoneId zone = tz == null || tz.isBlank() ? ZoneId.systemDefault() : ZoneId.of(tz);
            ZonedDateTime soon = ZonedDateTime.now(zone).truncatedTo(ChronoUnit.HOURS).plusHours(1);
            List<Slot> all = new ArrayList<>();
            for (String id : List.of("prc-meera", "prc-james", "prc-sofia")) {
                for (int i = 0; i < 6; i++) {
                    ZonedDateTime s = soon.minusMinutes(30).plusMinutes(30L * i);
                    all.add(new Slot(id, s.toInstant(), s.plusMinutes(30).toInstant()));
                }
                for (int day = 1; day <= 10; day++) {
                    ZonedDateTime date = ZonedDateTime.now(zone).truncatedTo(ChronoUnit.DAYS).plusDays(day);
                    if (date.getDayOfWeek() == DayOfWeek.SUNDAY) continue;
                    for (int[] block : new int[][]{{9, 12}, {14, 17}}) {
                        for (ZonedDateTime s = date.withHour(block[0]); s.getHour() < block[1]; s = s.plusMinutes(30)) {
                            all.add(new Slot(id, s.toInstant(), s.plusMinutes(30).toInstant()));
                        }
                    }
                }
            }
            slots.saveAll(all);
        }
    }

    private static Practitioner profile(String id, String name, String specialty, String credentials, String bio,
                                        String languages, int years) {
        Practitioner p = new Practitioner(id, name, specialty);
        p.credentials = credentials;
        p.bio = bio;
        p.languages = languages;
        p.yearsExperience = years;
        p.verified = true;
        return p;
    }
}
