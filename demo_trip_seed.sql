-- SchoolPool: fresh Demo GPS trip dataset
-- Login password for all demo users: demo1234
-- Safe to run repeatedly: it removes only these demo emails and their demo records.

SET FOREIGN_KEY_CHECKS = 0;

-- Remove previous demo trip data first
DELETE FROM group_checkins
WHERE trip_id IN (
  SELECT id FROM group_trips
  WHERE group_id IN (
    SELECT id FROM sharing_groups
    WHERE driver_id IN (SELECT id FROM users WHERE email IN (
      'gps.driver@schoolpool.test',
      'gps.parent1@schoolpool.test',
      'gps.parent2@schoolpool.test'
    ))
  )
);

DELETE FROM group_locations
WHERE trip_id IN (
  SELECT id FROM group_trips
  WHERE group_id IN (
    SELECT id FROM sharing_groups
    WHERE driver_id IN (SELECT id FROM users WHERE email IN (
      'gps.driver@schoolpool.test',
      'gps.parent1@schoolpool.test',
      'gps.parent2@schoolpool.test'
    ))
  )
);

DELETE FROM group_trips
WHERE group_id IN (
  SELECT id FROM sharing_groups
  WHERE driver_id IN (SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  ))
);

DELETE FROM group_rota
WHERE group_id IN (
  SELECT id FROM sharing_groups
  WHERE driver_id IN (SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  ))
);

DELETE FROM group_drivers
WHERE group_id IN (
  SELECT id FROM sharing_groups
  WHERE driver_id IN (SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  ))
);

DELETE FROM group_members
WHERE group_id IN (
  SELECT id FROM sharing_groups
  WHERE driver_id IN (SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  ))
);

DELETE FROM sharing_groups
WHERE driver_id IN (
  SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  )
);

DELETE FROM students
WHERE parent_id IN (
  SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  )
);

DELETE FROM vehicles
WHERE user_id IN (
  SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  )
);

DELETE FROM verifications
WHERE user_id IN (
  SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  )
);

DELETE FROM auth_tokens
WHERE user_id IN (
  SELECT id FROM users WHERE email IN (
    'gps.driver@schoolpool.test',
    'gps.parent1@schoolpool.test',
    'gps.parent2@schoolpool.test'
  )
);

DELETE FROM users
WHERE email IN (
  'gps.driver@schoolpool.test',
  'gps.parent1@schoolpool.test',
  'gps.parent2@schoolpool.test'
);

-- One school used by all three children.
INSERT INTO schools(name,lat,lng)
VALUES ('Bahan International School (GPS Demo)',16.8160,96.1470);

SET @school = LAST_INSERT_ID();

-- All three are rider accounts so they can open "Shared rides".
-- The driver-parent is fully verified as a driver.
INSERT INTO users
(name,email,phone,pass,role,home_lat,home_lng,home_name)
VALUES
('Demo Driver Parent','gps.driver@schoolpool.test','+95 9 700000001',
 '$2y$12$XG7PJD2U8soZVior964Xn.t4y7A5RQ/ElgkjwcKjElHnLgav5mfDa',
 'rider',16.8100,96.1500,'Demo Driver Home');

SET @driver = LAST_INSERT_ID();

INSERT INTO users
(name,email,phone,pass,role,home_lat,home_lng,home_name)
VALUES
('Demo Parent One','gps.parent1@schoolpool.test','+95 9 700000002',
 '$2y$12$XG7PJD2U8soZVior964Xn.t4y7A5RQ/ElgkjwcKjElHnLgav5mfDa',
 'rider',16.8120,96.1510,'Demo Parent One Home');

SET @parent1 = LAST_INSERT_ID();

INSERT INTO users
(name,email,phone,pass,role,home_lat,home_lng,home_name)
VALUES
('Demo Parent Two','gps.parent2@schoolpool.test','+95 9 700000003',
 '$2y$12$XG7PJD2U8soZVior964Xn.t4y7A5RQ/ElgkjwcKjElHnLgav5mfDa',
 'rider',16.8140,96.1490,'Demo Parent Two Home');

SET @parent2 = LAST_INSERT_ID();

-- Driver verification
INSERT INTO verifications(user_id,layer,detail,status) VALUES
(@driver,'phone','+95 9 700000001','approved'),
(@driver,'id','DEMO-ID-001','approved'),
(@driver,'license','DEMO-LIC-001','approved'),
(@driver,'vehicle','DEMO-VEH-001','approved');

-- Rider verification
INSERT INTO verifications(user_id,layer,detail,status) VALUES
(@parent1,'phone','+95 9 700000002','approved'),
(@parent1,'id','DEMO-ID-002','approved'),
(@parent2,'phone','+95 9 700000003','approved'),
(@parent2,'id','DEMO-ID-003','approved');

-- Demo vehicle
INSERT INTO vehicles(user_id,make,model,plate,color,year,seats)
VALUES(@driver,'Toyota','Harrier','GPS-DEMO-01','White',2021,5);

-- Three children: one for each family.
INSERT INTO students
(parent_id,name,grade,school_id,school_no,status,school_start,pickup_time,seat_need,drop_code)
VALUES
(@driver,'Ava Demo','Grade 4',@school,'GPS-D001','approved','07:15:00','06:40:00',1,'4821');

SET @child1 = LAST_INSERT_ID();

INSERT INTO students
(parent_id,name,grade,school_id,school_no,status,school_start,pickup_time,seat_need,drop_code)
VALUES
(@parent1,'Mia Demo','Grade 4',@school,'GPS-D002','approved','07:15:00','06:45:00',1,'5732');

SET @child2 = LAST_INSERT_ID();

INSERT INTO students
(parent_id,name,grade,school_id,school_no,status,school_start,pickup_time,seat_need,drop_code)
VALUES
(@parent2,'Leo Demo','Grade 4',@school,'GPS-D003','approved','07:15:00','06:50:00',1,'6148');

SET @child3 = LAST_INSERT_ID();

-- Active shared group.
INSERT INTO sharing_groups
(driver_id,monthly_cost,depart_time,seats,status,start_date)
VALUES(@driver,90000,'06:20:00',4,'active',CURDATE());

SET @gid = LAST_INSERT_ID();

INSERT INTO group_members(group_id,student_id,parent_id,accepted,accepted_at) VALUES
(@gid,@child1,@driver,1,NOW()),
(@gid,@child2,@parent1,1,NOW()),
(@gid,@child3,@parent2,1,NOW());

INSERT IGNORE INTO group_drivers(group_id,parent_id)
VALUES(@gid,@driver);

-- Today must belong to the demo driver so the Start today's ride button appears.
INSERT INTO group_rota(group_id,day,driver_id)
VALUES(@gid,CURDATE(),@driver)
ON DUPLICATE KEY UPDATE driver_id=VALUES(driver_id);

-- Make sure the demo account has a fresh 20-day rota.
INSERT IGNORE INTO group_rota(group_id,day,driver_id)
SELECT @gid, d, @driver
FROM (
  SELECT CURDATE() d
  UNION ALL SELECT DATE_ADD(CURDATE(),INTERVAL 1 DAY)
  UNION ALL SELECT DATE_ADD(CURDATE(),INTERVAL 2 DAY)
  UNION ALL SELECT DATE_ADD(CURDATE(),INTERVAL 3 DAY)
  UNION ALL SELECT DATE_ADD(CURDATE(),INTERVAL 4 DAY)
) x
WHERE WEEKDAY(d) < 5;

SET FOREIGN_KEY_CHECKS = 1;

-- Verify the created demo setup.
SELECT
  @gid AS demo_group_id,
  @driver AS driver_user_id,
  @child1 AS driver_child_id,
  @child2 AS parent1_child_id,
  @child3 AS parent2_child_id,
  @school AS school_id;
